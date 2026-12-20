import assert from "node:assert/strict";
import test from "node:test";
import { MENU_UPLOAD_MAX_BYTES } from "../lib/domain";
import { cloneDemoExtractedSample } from "../lib/integrations/sample-menu";
import {
  detectImageMimeFromBytes,
  sanitizeUploadFileName,
  saveMenuSchema,
  validateMenuImageBytes,
  validateMenuImageMetadata,
} from "../lib/validators/menu-sync";
import {
  messPulseQuerySchema,
  submitPulseRatingSchema,
  switchDemoStudentSchema,
} from "../lib/validators/mess-pulse";

test("saveMenuSchema accepts the bundled demo sample menu", () => {
  const sample = cloneDemoExtractedSample();
  const parsed = saveMenuSchema.safeParse({
    ...sample,
    sourceLabel: "demo_extraction",
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.dishes.length, 63);
    assert.equal(parsed.data.hostelBlock, null);
  }
});

test("saveMenuSchema rejects client-supplied IDs and ownership fields", () => {
  const base = {
    title: "Week Menu",
    weekStartDate: "2026-12-28",
    hostelBlock: null,
    dishes: [
      {
        mealDate: "2026-12-28",
        mealType: "dinner",
        dishName: "Dal Tadka",
        category: "main",
        isVeg: true,
      },
    ],
  };

  assert.equal(
    saveMenuSchema.safeParse({ ...base, id: "00000000-0000-0000-0000-000000000001" })
      .success,
    false,
  );
  assert.equal(
    saveMenuSchema.safeParse({ ...base, uploadedBy: "attacker-user-id" }).success,
    false,
  );
  assert.equal(
    saveMenuSchema.safeParse({ ...base, datasetTag: "demo_seed_v1" }).success,
    false,
  );
  assert.equal(
    saveMenuSchema.safeParse({ ...base, status: "archived" }).success,
    false,
  );
});

test("saveMenuSchema rejects invalid dates, empty dishes, and duplicate dishes in the same meal", () => {
  assert.equal(
    saveMenuSchema.safeParse({
      title: "Bad Week",
      weekStartDate: "2026-02-30",
      hostelBlock: null,
      dishes: [
        {
          mealDate: "2026-02-30",
          mealType: "lunch",
          dishName: "Rice",
          category: "rice",
          isVeg: true,
        },
      ],
    }).success,
    false,
  );

  assert.equal(
    saveMenuSchema.safeParse({
      title: "Empty Menu",
      weekStartDate: "2026-12-28",
      hostelBlock: null,
      dishes: [],
    }).success,
    false,
  );

  const dupResult = saveMenuSchema.safeParse({
    title: "Duplicate Dish Menu",
    weekStartDate: "2026-12-28",
    hostelBlock: "A",
    dishes: [
      {
        mealDate: "2026-12-28",
        mealType: "dinner",
        dishName: "Paneer Tikka",
        category: "main",
        isVeg: true,
      },
      {
        mealDate: "2026-12-28",
        mealType: "dinner",
        dishName: "paneer tikka",
        category: "main",
        isVeg: true,
      },
    ],
  });
  assert.equal(dupResult.success, false);
});

test("validateMenuImageMetadata and validateMenuImageBytes enforce strict image rules", () => {
  assert.equal(
    validateMenuImageMetadata({ name: "menu.pdf", type: "application/pdf", size: 1024 })
      .ok,
    false,
  );
  assert.equal(
    validateMenuImageMetadata({ name: "empty.png", type: "image/png", size: 0 }).ok,
    false,
  );
  assert.equal(
    validateMenuImageMetadata({
      name: "huge.jpg",
      type: "image/jpeg",
      size: MENU_UPLOAD_MAX_BYTES + 1,
    }).ok,
    false,
  );
  assert.equal(
    validateMenuImageMetadata({ name: "menu.png", type: "image/png", size: 2048 }).ok,
    true,
  );

  assert.equal(sanitizeUploadFileName("../../evil menu?.png"), "evil_menu_.png");

  const fakePng = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(detectImageMimeFromBytes(fakePng), null);
  assert.equal(validateMenuImageBytes("image/png", fakePng).ok, false);

  const realPngHeader = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0,
  ]);
  assert.equal(detectImageMimeFromBytes(realPngHeader), "image/png");
  assert.equal(validateMenuImageBytes("image/png", realPngHeader).ok, true);
  assert.equal(validateMenuImageBytes("image/jpeg", realPngHeader).ok, false);

  const realJpegHeader = new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 0x01,
  ]);
  assert.equal(detectImageMimeFromBytes(realJpegHeader), "image/jpeg");
  assert.equal(validateMenuImageBytes("image/jpeg", realJpegHeader).ok, true);

  const realWebpHeader = new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
  ]);
  assert.equal(detectImageMimeFromBytes(realWebpHeader), "image/webp");
  assert.equal(validateMenuImageBytes("image/webp", realWebpHeader).ok, true);
});

test("submitPulseRatingSchema validates 1-5 ratings, reasons, and rejects client userId", () => {
  const valid = submitPulseRatingSchema.safeParse({
    mealDate: "2026-12-21",
    mealType: "dinner",
    rating: 2,
    reason: "repetitive",
    comment: "  Too watery tonight.  ",
  });
  assert.equal(valid.success, true);
  if (valid.success) {
    assert.equal(valid.data.comment, "Too watery tonight.");
  }

  // Reject client-supplied userId
  assert.equal(
    submitPulseRatingSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      rating: 4,
      userId: "spoofed-student-id",
    }).success,
    false,
  );

  // Reject out-of-range / non-integer ratings
  assert.equal(
    submitPulseRatingSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      rating: 0,
    }).success,
    false,
  );
  assert.equal(
    submitPulseRatingSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      rating: 6,
    }).success,
    false,
  );
  assert.equal(
    submitPulseRatingSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      rating: 3.5,
    }).success,
    false,
  );

  // Reject unknown reason or >280 char comment
  assert.equal(
    submitPulseRatingSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      rating: 2,
      reason: "bad_reason",
    }).success,
    false,
  );
  assert.equal(
    submitPulseRatingSchema.safeParse({
      mealDate: "2026-12-21",
      mealType: "dinner",
      rating: 3,
      comment: "a".repeat(281),
    }).success,
    false,
  );

  assert.equal(
    messPulseQuerySchema.safeParse({ date: "2026-12-21", meal: "dinner" }).success,
    true,
  );
  assert.equal(
    switchDemoStudentSchema.safeParse({ profileCode: "STU-A01" }).success,
    true,
  );
  assert.equal(
    switchDemoStudentSchema.safeParse({ profileCode: "WRD-001" }).success,
    false,
  );
});
