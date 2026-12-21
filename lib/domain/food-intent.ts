import type {
  BatchMemberStatus,
  BatchStatus,
  DataSource,
  DeliverySlot,
  HostelBlock,
  SkipPactStatus,
} from "./constants";
import { formatPricePaiseToInr } from "./food-discovery";

export const FOOD_INTENT_MIN_QUANTITY = 1;
export const FOOD_INTENT_MAX_QUANTITY = 20;

export type GroupCoordinationKind =
  | "empty"
  | "solo_interest"
  | "suggested_match"
  | "existing_batch_linked";

export interface GroupCoordinationItemInput {
  hostelBlock: HostelBlock;
  slotTime: DeliverySlot;
  skipPactStatus: Exclude<SkipPactStatus, "cancelled">;
  isCurrentStudent: boolean;
  restaurantId: string | null;
  restaurantName: string;
  itemId: string | null;
  itemName: string;
  quantity: number;
  unitPricePaise: number | null;
  linkedBatchStatus: BatchStatus | null;
}

export interface GroupBatchSummary {
  batchCode: string;
  status: BatchStatus;
  memberCount: number;
  includesCurrentStudent: boolean;
}

export interface GroupMenuItemAggregate {
  itemKey: string;
  itemId: string | null;
  itemName: string;
  studentCount: number;
  totalQuantity: number;
  unitPricePaise: number | null;
  unitPriceLabel: string | null;
  includesCurrentStudent: boolean;
}

export interface GroupRestaurantAggregate {
  restaurantKey: string;
  restaurantId: string | null;
  restaurantName: string;
  studentCount: number;
  openStudentCount: number;
  batchedStudentCount: number;
  totalQuantity: number;
  includesCurrentStudent: boolean;
  items: GroupMenuItemAggregate[];
}

export interface GroupSlotProposal {
  slotTime: DeliverySlot;
  hostelBlock: HostelBlock;
  kind: GroupCoordinationKind;
  totalStudents: number;
  openStudents: number;
  batchedStudents: number;
  totalQuantity: number;
  includesCurrentStudent: boolean;
  proposedRestaurant: GroupRestaurantAggregate | null;
  proposedItem: GroupMenuItemAggregate | null;
  restaurants: GroupRestaurantAggregate[];
  existingBatch: GroupBatchSummary | null;
}

export interface GroupCoordinationSummary {
  mealDate: string;
  mealType: "dinner";
  hostelBlock: HostelBlock;
  groupingRule: string;
  totalCompatibleStudents: number;
  slots: GroupSlotProposal[];
}

export interface FoodIntentDTO {
  id: string;
  skipPactId: string;
  skipPactStatus: SkipPactStatus;
  mealDate: string;
  mealType: "dinner";
  slotTime: DeliverySlot;
  hostelBlock: HostelBlock;
  dataSource: DataSource;
  restaurantId: string | null;
  restaurantName: string;
  itemId: string | null;
  itemName: string;
  quantity: number;
  unitPricePaise: number | null;
  unitPriceLabel: string | null;
  lineTotalPaise: number | null;
  lineTotalLabel: string | null;
  currency: "INR";
  sourceReference: string | null;
  hasBatchMemberReference: boolean;
  isLockedInBatch: boolean;
  linkedBatchMemberStatus: BatchMemberStatus | null;
  linkedBatchStatus: BatchStatus | null;
  createdAt: string;
  updatedAt: string;
}

export const FOOD_GROUPING_RULE_DESCRIPTION =
  "Intents are grouped deterministically by same dinner date, hostel block, and delivery slot (7:45 PM or 8:30 PM). Cancelled Skip Pacts are excluded. The proposed restaurant ranks by most compatible students, then total quantity, then restaurant name; the proposed item follows the same rule within that restaurant." as const;

function normalizeKeyPart(value: string | null | undefined, fallback: string): string {
  const trimmed = value?.trim().toLowerCase();
  if (trimmed && trimmed.length > 0) {
    return trimmed;
  }
  return fallback.trim().toLowerCase();
}

/**
 * Pure, deterministic group food coordination aggregator.
 *
 * Rule:
 * 1. Only intents belonging to the target (hostelBlock, slotTime) window with
 *    non-cancelled Skip Pacts ('active' or 'batched') are included.
 * 2. Restaurant key uses swiggy_restaurant_id when available, falling back to
 *    lowercased restaurant_name.
 * 3. Item key uses swiggy_item_id when available, falling back to lowercased item_name.
 * 4. Restaurants sort deterministically by:
 *      studentCount DESC -> totalQuantity DESC -> restaurantName ASC -> restaurantKey ASC.
 * 5. Items within each restaurant sort deterministically by:
 *      totalQuantity DESC -> studentCount DESC -> itemName ASC -> itemKey ASC.
 * 6. Status classification distinguishes open suggestions from existing demo batches:
 *      - An intent is treated as batch-linked when either its Skip Pact status is
 *        'batched', or linkedBatchStatus is non-null and not 'cancelled' (i.e., an
 *        active batch membership in a non-cancelled batch run).
 *      - Cancelled batch runs are NOT treated as active batches even if a historical
 *        database reference remains (locking is enforced separately on the intent DTO).
 *      - 'empty': no compatible intents in this slot.
 *      - 'existing_batch_linked': all intents are batch-linked (never claims a live
 *        group order was placed).
 *      - 'solo_interest': exactly 1 intent with openStudents > 0 (not yet a group match).
 *      - 'suggested_match': 2+ compatible student intents with at least one open intent.
 */
export function buildGroupSlotProposal(input: {
  hostelBlock: HostelBlock;
  slotTime: DeliverySlot;
  intents: readonly GroupCoordinationItemInput[];
  existingBatch: GroupBatchSummary | null;
}): GroupSlotProposal {
  const matching = input.intents.filter(
    (entry) =>
      entry.hostelBlock === input.hostelBlock && entry.slotTime === input.slotTime,
  );

  if (matching.length === 0) {
    return {
      slotTime: input.slotTime,
      hostelBlock: input.hostelBlock,
      kind: "empty",
      totalStudents: 0,
      openStudents: 0,
      batchedStudents: 0,
      totalQuantity: 0,
      includesCurrentStudent: false,
      proposedRestaurant: null,
      proposedItem: null,
      restaurants: [],
      existingBatch: input.existingBatch,
    };
  }

  interface MutableItem {
    itemKey: string;
    itemId: string | null;
    itemName: string;
    studentCount: number;
    totalQuantity: number;
    unitPricePaise: number | null;
    includesCurrentStudent: boolean;
  }

  interface MutableRestaurant {
    restaurantKey: string;
    restaurantId: string | null;
    restaurantName: string;
    studentCount: number;
    openStudentCount: number;
    batchedStudentCount: number;
    totalQuantity: number;
    includesCurrentStudent: boolean;
    items: Map<string, MutableItem>;
  }

  const restaurantMap = new Map<string, MutableRestaurant>();
  let openStudents = 0;
  let batchedStudents = 0;
  let totalQuantity = 0;
  let includesCurrentStudent = false;

  for (const entry of matching) {
    const hasActiveBatchLink =
      entry.linkedBatchStatus !== null && entry.linkedBatchStatus !== "cancelled";
    const isBatched = entry.skipPactStatus === "batched" || hasActiveBatchLink;
    if (isBatched) {
      batchedStudents += 1;
    } else {
      openStudents += 1;
    }
    totalQuantity += entry.quantity;
    if (entry.isCurrentStudent) {
      includesCurrentStudent = true;
    }

    const restaurantKey = entry.restaurantId
      ? `id:${normalizeKeyPart(entry.restaurantId, entry.restaurantName)}`
      : `name:${normalizeKeyPart(entry.restaurantName, "unknown")}`;

    let restaurantGroup = restaurantMap.get(restaurantKey);
    if (!restaurantGroup) {
      restaurantGroup = {
        restaurantKey,
        restaurantId: entry.restaurantId,
        restaurantName: entry.restaurantName,
        studentCount: 0,
        openStudentCount: 0,
        batchedStudentCount: 0,
        totalQuantity: 0,
        includesCurrentStudent: false,
        items: new Map<string, MutableItem>(),
      };
      restaurantMap.set(restaurantKey, restaurantGroup);
    }

    restaurantGroup.studentCount += 1;
    if (isBatched) {
      restaurantGroup.batchedStudentCount += 1;
    } else {
      restaurantGroup.openStudentCount += 1;
    }
    restaurantGroup.totalQuantity += entry.quantity;
    if (entry.isCurrentStudent) {
      restaurantGroup.includesCurrentStudent = true;
    }

    const itemKey = entry.itemId
      ? `id:${normalizeKeyPart(entry.itemId, entry.itemName)}`
      : `name:${normalizeKeyPart(entry.itemName, "unknown")}`;

    let itemGroup = restaurantGroup.items.get(itemKey);
    if (!itemGroup) {
      itemGroup = {
        itemKey,
        itemId: entry.itemId,
        itemName: entry.itemName,
        studentCount: 0,
        totalQuantity: 0,
        unitPricePaise: entry.unitPricePaise,
        includesCurrentStudent: false,
      };
      restaurantGroup.items.set(itemKey, itemGroup);
    }

    itemGroup.studentCount += 1;
    itemGroup.totalQuantity += entry.quantity;
    if (itemGroup.unitPricePaise === null && entry.unitPricePaise !== null) {
      itemGroup.unitPricePaise = entry.unitPricePaise;
    }
    if (entry.isCurrentStudent) {
      itemGroup.includesCurrentStudent = true;
    }
  }

  const restaurants: GroupRestaurantAggregate[] = Array.from(
    restaurantMap.values(),
  )
    .map((group) => {
      const items: GroupMenuItemAggregate[] = Array.from(group.items.values())
        .map((item) => ({
          itemKey: item.itemKey,
          itemId: item.itemId,
          itemName: item.itemName,
          studentCount: item.studentCount,
          totalQuantity: item.totalQuantity,
          unitPricePaise: item.unitPricePaise,
          unitPriceLabel:
            item.unitPricePaise !== null
              ? formatPricePaiseToInr(item.unitPricePaise)
              : null,
          includesCurrentStudent: item.includesCurrentStudent,
        }))
        .sort((a, b) => {
          if (b.totalQuantity !== a.totalQuantity) {
            return b.totalQuantity - a.totalQuantity;
          }
          if (b.studentCount !== a.studentCount) {
            return b.studentCount - a.studentCount;
          }
          const nameCmp = a.itemName.localeCompare(b.itemName);
          if (nameCmp !== 0) {
            return nameCmp;
          }
          return a.itemKey.localeCompare(b.itemKey);
        });

      return {
        restaurantKey: group.restaurantKey,
        restaurantId: group.restaurantId,
        restaurantName: group.restaurantName,
        studentCount: group.studentCount,
        openStudentCount: group.openStudentCount,
        batchedStudentCount: group.batchedStudentCount,
        totalQuantity: group.totalQuantity,
        includesCurrentStudent: group.includesCurrentStudent,
        items,
      };
    })
    .sort((a, b) => {
      if (b.studentCount !== a.studentCount) {
        return b.studentCount - a.studentCount;
      }
      if (b.totalQuantity !== a.totalQuantity) {
        return b.totalQuantity - a.totalQuantity;
      }
      const nameCmp = a.restaurantName.localeCompare(b.restaurantName);
      if (nameCmp !== 0) {
        return nameCmp;
      }
      return a.restaurantKey.localeCompare(b.restaurantKey);
    });

  const proposedRestaurant = restaurants[0] ?? null;
  const proposedItem = proposedRestaurant?.items[0] ?? null;
  const totalStudents = matching.length;

  let kind: GroupCoordinationKind;
  if (openStudents === 0 && batchedStudents > 0) {
    kind = "existing_batch_linked";
  } else if (totalStudents === 1) {
    kind = "solo_interest";
  } else {
    kind = "suggested_match";
  }

  return {
    slotTime: input.slotTime,
    hostelBlock: input.hostelBlock,
    kind,
    totalStudents,
    openStudents,
    batchedStudents,
    totalQuantity,
    includesCurrentStudent,
    proposedRestaurant,
    proposedItem,
    restaurants,
    existingBatch: input.existingBatch,
  };
}
