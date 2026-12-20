"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Edit3,
  FileImage,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import {
  DISH_CATEGORIES,
  DISH_CATEGORY_LABELS,
  HOSTEL_BLOCKS,
  MEAL_TYPES,
  MEAL_TYPE_LABELS,
  MENU_UPLOAD_ALLOWED_MIME_TYPES,
  MENU_UPLOAD_MAX_BYTES,
  formatShortDate,
  formatWeekdayShort,
  getWeekDates,
  isValidIsoDate,
  type DishCategory,
  type HostelBlock,
  type MealType,
  type MenuSourceLabel,
} from "@/lib/domain";
import type {
  ActiveMenuDTO,
  MenuSummaryDTO,
} from "@/lib/server/menu-sync-service";
import type { ExtractedMenuDraft } from "@/lib/validators/menu-sync";
import {
  validateMenuImageMetadata,
} from "@/lib/validators/menu-sync";
import {
  CategoryTag,
  DietBadge,
  formatMenuSourceLabel,
} from "@/components/diet-badge";

interface ExtractionCapabilityClient {
  liveVisionConfigured: boolean;
  providerKey: "gemini" | "openai" | null;
  providerLabel: string;
  modelName: string | null;
}

interface SafeUploadReferenceClient {
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Short: string;
  storageMode: "transient_memory";
}

interface ReviewDish {
  clientId: string;
  mealDate: string;
  mealType: MealType;
  dishName: string;
  category: DishCategory;
  isVeg: boolean;
}

interface ReviewDraftState {
  title: string;
  weekStartDate: string;
  hostelBlock: HostelBlock | null;
  sourceLabel: MenuSourceLabel;
  providerLabel: string;
  isLiveAi: boolean;
  notice: string;
  uploadReference: SafeUploadReferenceClient | null;
  dishes: ReviewDish[];
}

interface MenuSyncClientProps {
  initialActiveMenu: ActiveMenuDTO | null;
  initialMenus: MenuSummaryDTO[];
  initialCapability: ExtractionCapabilityClient;
  sampleDraft: ExtractedMenuDraft;
  databaseUnavailable?: boolean;
}

function makeClientId(prefix = "dish"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 10)}`;
}

function draftToReviewState(
  draft: ExtractedMenuDraft,
  meta: {
    sourceLabel: MenuSourceLabel;
    providerLabel: string;
    isLiveAi: boolean;
    notice: string;
    uploadReference: SafeUploadReferenceClient | null;
  },
): ReviewDraftState {
  return {
    title: draft.title,
    weekStartDate: draft.weekStartDate,
    hostelBlock: draft.hostelBlock,
    sourceLabel: meta.sourceLabel,
    providerLabel: meta.providerLabel,
    isLiveAi: meta.isLiveAi,
    notice: meta.notice,
    uploadReference: meta.uploadReference,
    dishes: draft.dishes.map((d) => ({
      clientId: makeClientId(),
      mealDate: d.mealDate,
      mealType: d.mealType,
      dishName: d.dishName,
      category: d.category,
      isVeg: d.isVeg,
    })),
  };
}

function activeMenuToReviewState(menu: ActiveMenuDTO): ReviewDraftState {
  const source = formatMenuSourceLabel(menu.sourceLabel);
  const validSource: MenuSourceLabel =
    menu.sourceLabel === "demo_extraction" ||
    menu.sourceLabel === "demo_fixture" ||
    menu.sourceLabel === "manual_review" ||
    menu.sourceLabel === "openai_vision" ||
    menu.sourceLabel === "gemini_vision"
      ? menu.sourceLabel
      : "manual_review";

  return {
    title: menu.title,
    weekStartDate: menu.weekStartDate,
    hostelBlock: menu.hostelBlock,
    sourceLabel: validSource,
    providerLabel: source.text,
    isLiveAi: source.isLiveAi,
    notice: "Editing a copy of the saved active menu. Changes are not written until you click Save weekly menu.",
    uploadReference: null,
    dishes: menu.dishes.map((d) => ({
      clientId: makeClientId(),
      mealDate: d.mealDate,
      mealType: d.mealType,
      dishName: d.dishName,
      category: d.category,
      isVeg: d.isVeg,
    })),
  };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUpdatedAt(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) {
    return iso;
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(dt);
}

export function MenuSyncClient({
  initialActiveMenu,
  initialMenus,
  initialCapability,
  sampleDraft,
  databaseUnavailable = false,
}: MenuSyncClientProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const reviewSectionRef = useRef<HTMLElement | null>(null);

  const [capability, setCapability] =
    useState<ExtractionCapabilityClient>(initialCapability);
  const [activeMenu, setActiveMenu] = useState<ActiveMenuDTO | null>(
    initialActiveMenu,
  );
  const [menus, setMenus] = useState<MenuSummaryDTO[]>(initialMenus);

  // Upload state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Extraction state
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractErrorWasLive, setExtractErrorWasLive] = useState(false);

  // Review form state (never persisted until user clicks Save)
  const [reviewDraft, setReviewDraft] = useState<ReviewDraftState | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [reviewDay, setReviewDay] = useState<string>(sampleDraft.weekStartDate);
  const [reviewMeal, setReviewMeal] = useState<MealType>("dinner");

  // Save state
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = useState<string | null>(null);

  // Active menu browser state
  const initialWeekDates = initialActiveMenu
    ? getWeekDates(initialActiveMenu.weekStartDate)
    : getWeekDates(sampleDraft.weekStartDate);
  const [activeDay, setActiveDay] = useState<string>(
    initialWeekDates[0] ?? sampleDraft.weekStartDate,
  );
  const [activeMeal, setActiveMeal] = useState<MealType>("dinner");
  const [isSwitchingMenu, setIsSwitchingMenu] = useState(false);
  const [menuLoadError, setMenuLoadError] = useState<string | null>(
    databaseUnavailable
      ? "Database connection is unavailable. You can still preview the demo sample menu below."
      : null,
  );

  // Clean up object URLs on unmount or file change.
  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  const handleFileSelection = (file: File | null) => {
    setExtractError(null);
    setExtractErrorWasLive(false);
    setSaveSuccess(null);

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
    }

    if (!file) {
      setSelectedFile(null);
      setUploadError(null);
      return;
    }

    const validation = validateMenuImageMetadata({
      name: file.name,
      type: file.type,
      size: file.size,
    });

    if (!validation.ok) {
      setSelectedFile(null);
      setUploadError(validation.error);
      return;
    }

    setUploadError(null);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearSelectedFile = () => {
    handleFileSelection(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const scrollToReview = () => {
    requestAnimationFrame(() => {
      reviewSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    });
  };

  const runExtraction = async (options: { forceDemo: boolean }) => {
    setExtractError(null);
    setExtractErrorWasLive(false);
    setSaveError(null);
    setSaveSuccess(null);

    if (!options.forceDemo && !selectedFile) {
      setUploadError("Please select a JPG, PNG, or WebP menu photo first.");
      return;
    }

    setIsExtracting(true);
    try {
      let response: Response;
      if (options.forceDemo && !selectedFile) {
        response = await fetch("/api/menu-sync/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: "sample" }),
        });
      } else {
        const formData = new FormData();
        if (options.forceDemo) {
          formData.append("mode", "sample");
        }
        if (selectedFile) {
          formData.append("image", selectedFile);
        }
        response = await fetch("/api/menu-sync/extract", {
          method: "POST",
          body: formData,
        });
      }

      const data = (await response.json()) as {
        error?: string;
        isLiveAi?: boolean;
        providerLabel?: string;
        sourceLabel?: MenuSourceLabel;
        notice?: string;
        uploadReference?: SafeUploadReferenceClient | null;
        draft?: ExtractedMenuDraft;
        capability?: ExtractionCapabilityClient;
      };

      if (data.capability) {
        setCapability(data.capability);
      }

      if (!response.ok || !data.draft) {
        setExtractError(
          data.error ?? "Extraction failed. Please review your image and retry.",
        );
        setExtractErrorWasLive(Boolean(data.isLiveAi));
        return;
      }

      const nextReview = draftToReviewState(data.draft, {
        sourceLabel: data.sourceLabel ?? "demo_extraction",
        providerLabel: data.providerLabel ?? "Demo extraction",
        isLiveAi: Boolean(data.isLiveAi),
        notice:
          data.notice ??
          "Review and edit every day, meal, and dish below before saving.",
        uploadReference: data.uploadReference ?? null,
      });

      setReviewDraft(nextReview);
      setIsDirty(true);
      const dates = isValidIsoDate(nextReview.weekStartDate)
        ? getWeekDates(nextReview.weekStartDate)
        : [];
      setReviewDay(dates[0] ?? nextReview.weekStartDate);
      setReviewMeal("dinner");
      scrollToReview();
    } catch {
      setExtractError(
        "Could not reach the extraction endpoint. Please check the server and retry.",
      );
    } finally {
      setIsExtracting(false);
    }
  };

  const openSampleLocally = () => {
    setExtractError(null);
    setExtractErrorWasLive(false);
    setSaveError(null);
    setSaveSuccess(null);
    const nextReview = draftToReviewState(sampleDraft, {
      sourceLabel: "demo_extraction",
      providerLabel: "Demo extraction",
      isLiveAi: false,
      notice:
        "Bundled deterministic demo sample loaded for editing. Click Save weekly menu to persist changes to Postgres.",
      uploadReference: null,
    });
    setReviewDraft(nextReview);
    setIsDirty(true);
    setReviewDay(sampleDraft.weekStartDate);
    setReviewMeal("dinner");
    scrollToReview();
  };

  const openActiveMenuInReview = () => {
    if (!activeMenu) {
      openSampleLocally();
      return;
    }
    setSaveError(null);
    setSaveSuccess(null);
    setExtractError(null);
    const nextReview = activeMenuToReviewState(activeMenu);
    setReviewDraft(nextReview);
    setIsDirty(false);
    setReviewDay(activeDay);
    setReviewMeal(activeMeal);
    scrollToReview();
  };

  const updateDraftField = <K extends keyof ReviewDraftState>(
    key: K,
    value: ReviewDraftState[K],
  ) => {
    setReviewDraft((prev) => {
      if (!prev) {
        return prev;
      }
      return { ...prev, [key]: value };
    });
    setIsDirty(true);
    setSaveError(null);
    setSaveSuccess(null);
  };

  const handleWeekStartChange = (newStart: string) => {
    setReviewDraft((prev) => {
      if (!prev) {
        return prev;
      }
      // Shift dish dates when both old and new dates are valid ISO dates.
      let dishes = prev.dishes;
      if (isValidIsoDate(prev.weekStartDate) && isValidIsoDate(newStart)) {
        const oldDates = getWeekDates(prev.weekStartDate);
        const newDates = getWeekDates(newStart);
        const map = new Map<string, string>();
        oldDates.forEach((d, idx) => {
          const target = newDates[idx];
          if (target) {
            map.set(d, target);
          }
        });
        dishes = prev.dishes.map((dish) => ({
          ...dish,
          mealDate: map.get(dish.mealDate) ?? newStart,
        }));
        setReviewDay(newDates[0] ?? newStart);
      }
      return { ...prev, weekStartDate: newStart, dishes };
    });
    setIsDirty(true);
    setSaveError(null);
    setSaveSuccess(null);
  };

  const updateDish = (
    clientId: string,
    patch: Partial<Pick<ReviewDish, "dishName" | "category" | "isVeg">>,
  ) => {
    setReviewDraft((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        dishes: prev.dishes.map((d) =>
          d.clientId === clientId ? { ...d, ...patch } : d,
        ),
      };
    });
    setIsDirty(true);
    setSaveError(null);
    setSaveSuccess(null);
  };

  const removeDish = (clientId: string) => {
    setReviewDraft((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        dishes: prev.dishes.filter((d) => d.clientId !== clientId),
      };
    });
    setIsDirty(true);
    setSaveError(null);
    setSaveSuccess(null);
  };

  const addDish = () => {
    setReviewDraft((prev) => {
      if (!prev) {
        return prev;
      }
      return {
        ...prev,
        dishes: [
          ...prev.dishes,
          {
            clientId: makeClientId(),
            mealDate: reviewDay,
            mealType: reviewMeal,
            dishName: "",
            category: "main",
            isVeg: true,
          },
        ],
      };
    });
    setIsDirty(true);
    setSaveError(null);
    setSaveSuccess(null);
  };

  const handleSaveMenu = async () => {
    if (!reviewDraft) {
      return;
    }
    setSaveError(null);
    setSaveSuccess(null);

    if (reviewDraft.title.trim().length < 3) {
      setSaveError("Menu title must be at least 3 characters.");
      return;
    }
    if (!isValidIsoDate(reviewDraft.weekStartDate)) {
      setSaveError("Choose a valid week start date (YYYY-MM-DD).");
      return;
    }
    if (reviewDraft.dishes.length === 0) {
      setSaveError("Add at least one dish before saving the weekly menu.");
      return;
    }

    const blankDish = reviewDraft.dishes.find(
      (d) => d.dishName.trim().length < 2,
    );
    if (blankDish) {
      setReviewDay(blankDish.mealDate);
      setReviewMeal(blankDish.mealType);
      setSaveError(
        `Every dish name needs at least 2 characters (check ${formatWeekdayShort(blankDish.mealDate)} ${MEAL_TYPE_LABELS[blankDish.mealType]}).`,
      );
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        title: reviewDraft.title.trim(),
        weekStartDate: reviewDraft.weekStartDate,
        hostelBlock: reviewDraft.hostelBlock,
        sourceLabel: reviewDraft.sourceLabel,
        dishes: reviewDraft.dishes.map((d) => ({
          mealDate: d.mealDate,
          mealType: d.mealType,
          dishName: d.dishName.trim(),
          category: d.category,
          isVeg: d.isVeg,
        })),
      };

      const response = await fetch("/api/menu-sync/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = (await response.json()) as {
        error?: string;
        action?: "created" | "updated";
        menu?: ActiveMenuDTO;
        menus?: MenuSummaryDTO[];
        removedDishCount?: number;
      };

      if (!response.ok || !data.menu) {
        setSaveError(data.error ?? "Failed to save weekly menu.");
        return;
      }

      setActiveMenu(data.menu);
      if (data.menus) {
        setMenus(data.menus);
      }
      setMenuLoadError(null);
      setIsDirty(false);
      setActiveDay(reviewDay);
      setActiveMeal(reviewMeal);

      const actionText = data.action === "created" ? "created" : "updated";
      const removedNote =
        data.removedDishCount && data.removedDishCount > 0
          ? ` (${data.removedDishCount} removed)`
          : "";
      setSaveSuccess(
        `Weekly menu ${actionText} and published with ${data.menu.itemCount} dishes${removedNote}.`,
      );
    } catch {
      setSaveError("Could not reach the save endpoint. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectSavedMenu = async (menuSummary: MenuSummaryDTO) => {
    setIsSwitchingMenu(true);
    setMenuLoadError(null);
    try {
      const blockQuery = menuSummary.hostelBlock ?? "campus";
      const response = await fetch(
        `/api/menu-sync/active?week=${encodeURIComponent(menuSummary.weekStartDate)}&block=${encodeURIComponent(blockQuery)}`,
        { cache: "no-store" },
      );
      const data = (await response.json()) as {
        error?: string;
        activeMenu?: ActiveMenuDTO | null;
      };
      if (!response.ok || !data.activeMenu) {
        setMenuLoadError(data.error ?? "Could not load the selected menu.");
        return;
      }
      setActiveMenu(data.activeMenu);
      const dates = getWeekDates(data.activeMenu.weekStartDate);
      setActiveDay(dates[0] ?? data.activeMenu.weekStartDate);
    } catch {
      setMenuLoadError("Failed to fetch the selected menu. Please retry.");
    } finally {
      setIsSwitchingMenu(false);
    }
  };

  const reviewWeekDates = useMemo(() => {
    if (!reviewDraft || !isValidIsoDate(reviewDraft.weekStartDate)) {
      return [];
    }
    return getWeekDates(reviewDraft.weekStartDate);
  }, [reviewDraft]);

  const reviewDishesForSelection = useMemo(() => {
    if (!reviewDraft) {
      return [];
    }
    return reviewDraft.dishes.filter(
      (d) => d.mealDate === reviewDay && d.mealType === reviewMeal,
    );
  }, [reviewDraft, reviewDay, reviewMeal]);

  const activeWeekDates = useMemo(() => {
    if (!activeMenu) {
      return getWeekDates(sampleDraft.weekStartDate);
    }
    return getWeekDates(activeMenu.weekStartDate);
  }, [activeMenu, sampleDraft.weekStartDate]);

  const activeDishesForSelection = useMemo(() => {
    if (!activeMenu) {
      return [];
    }
    return activeMenu.dishes.filter(
      (d) => d.mealDate === activeDay && d.mealType === activeMeal,
    );
  }, [activeMenu, activeDay, activeMeal]);

  const activeSourceMeta = activeMenu
    ? formatMenuSourceLabel(activeMenu.sourceLabel)
    : null;

  return (
    <div className="space-y-8">
      {/* Header */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cream-300 bg-cream-50 px-3 py-1 text-xs font-medium text-charcoal-700">
              <Sparkles className="h-3.5 w-3.5 text-accent-500" aria-hidden="true" />
              {capability.liveVisionConfigured
                ? capability.providerLabel
                : "Demo extraction"}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cream-300 bg-cream-50 px-3 py-1 text-xs font-medium text-charcoal-500">
              <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" aria-hidden="true" />
              {capability.liveVisionConfigured
                ? "Server-side key active"
                : "No vision key configured · not live AI"}
            </span>
          </div>
          <h1 className="text-3xl font-semibold tracking-tight text-charcoal-900">
            Menu Sync
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-charcoal-500 sm:text-base">
            Upload a hostel mess menu photo, extract the weekly dishes for review,
            edit anything before saving, and publish the active campus menu for Mess Pulse.
          </p>
        </div>

        <Link
          href={`/student?date=${encodeURIComponent(activeDay)}&meal=${encodeURIComponent(activeMeal)}`}
          className="inline-flex w-fit items-center gap-2 rounded-xl border border-cream-300 bg-cream-50 px-4 py-2.5 text-sm font-medium text-charcoal-900 transition-colors hover:border-charcoal-500 hover:bg-cream-200"
        >
          Open Mess Pulse
          <ArrowRight className="h-4 w-4 text-accent-600" aria-hidden="true" />
        </Link>
      </header>

      {/* Step 1: Image Upload & Extraction */}
      <section
        aria-labelledby="upload-section-heading"
        className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-7"
      >
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-600">
              Step 1 &middot; Extract Draft
            </p>
            <h2
              id="upload-section-heading"
              className="mt-1 text-xl font-semibold tracking-tight text-charcoal-900"
            >
              Upload mess menu photo
            </h2>
          </div>
          <span className="text-xs text-charcoal-500">
            JPG, PNG, or WebP &middot; Max 5 MB
          </span>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[1.25fr_1fr]">
          {/* Dropzone / Preview */}
          <div className="space-y-3">
            <input
              ref={fileInputRef}
              id="menu-image-input"
              type="file"
              accept={MENU_UPLOAD_ALLOWED_MIME_TYPES.join(",")}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0] ?? null;
                handleFileSelection(file);
              }}
            />

            {!selectedFile ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0] ?? null;
                  handleFileSelection(file);
                }}
                className={`flex min-h-[200px] flex-col items-center justify-center rounded-xl border-2 border-dashed p-6 text-center transition-colors ${
                  isDragging
                    ? "border-accent-500 bg-accent-soft/70"
                    : "border-cream-300 bg-cream-100/70 hover:border-cream-400"
                }`}
              >
                <div className="mb-3 inline-flex h-12 w-12 items-center justify-center rounded-xl border border-cream-300 bg-cream-50 text-accent-600">
                  <Upload className="h-5 w-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-medium text-charcoal-900">
                  Drag and drop your weekly mess menu image here
                </p>
                <p className="mt-1 text-xs text-charcoal-500">
                  Accepted: JPG, PNG, WebP up to {formatBytes(MENU_UPLOAD_MAX_BYTES)}.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="mt-4 inline-flex items-center gap-2 rounded-lg border border-cream-300 bg-cream-50 px-4 py-2 text-xs font-semibold text-charcoal-900 transition-colors hover:border-charcoal-500 hover:bg-cream-200"
                >
                  <FileImage className="h-3.5 w-3.5" aria-hidden="true" />
                  Choose image file
                </button>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-cream-300 bg-cream-100">
                <div className="relative flex max-h-[260px] items-center justify-center bg-charcoal-900/5 p-3">
                  {previewUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={previewUrl}
                      alt={`Preview of ${selectedFile.name}`}
                      className="max-h-[236px] w-auto rounded-lg object-contain shadow-xs"
                    />
                  )}
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    aria-label="Remove selected image"
                    className="absolute right-3 top-3 inline-flex h-8 w-8 items-center justify-center rounded-full border border-cream-300 bg-cream-50/95 text-charcoal-700 shadow-xs transition-colors hover:bg-cream-200 hover:text-charcoal-900"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-cream-300 bg-cream-50 px-4 py-2.5 text-xs">
                  <div className="min-w-0">
                    <p className="truncate font-medium text-charcoal-900">
                      {selectedFile.name}
                    </p>
                    <p className="text-charcoal-500">
                      {selectedFile.type} &middot; {formatBytes(selectedFile.size)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="shrink-0 font-semibold text-accent-600 hover:text-accent-500"
                  >
                    Replace
                  </button>
                </div>
              </div>
            )}

            {uploadError && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-900"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
                <span>{uploadError}</span>
              </div>
            )}
          </div>

          {/* Controls & Mode Info */}
          <div className="flex flex-col justify-between gap-4 rounded-xl border border-cream-300 bg-cream-100/70 p-5">
            <div className="space-y-3">
              <div className="rounded-lg border border-cream-300 bg-cream-50 p-3.5 text-xs leading-relaxed text-charcoal-700">
                <p className="font-semibold text-charcoal-900">
                  Extraction mode:{" "}
                  <span className="text-accent-600">
                    {capability.liveVisionConfigured
                      ? capability.providerLabel
                      : "Demo extraction"}
                  </span>
                </p>
                <p className="mt-1 text-charcoal-500">
                  {capability.liveVisionConfigured
                    ? "Your uploaded photo is sent transiently to the configured server-side vision provider. Keys never reach the browser."
                    : "No vision API key is configured on the server. Processing returns a deterministic bundled sample menu labeled Demo extraction so you can test the full review-and-save flow."}
                </p>
              </div>
              <p className="text-xs text-charcoal-500">
                Raw image bytes are processed transiently in memory and are{" "}
                <strong className="font-semibold text-charcoal-700">
                  never stored in Postgres
                </strong>
                . Extracted dishes always open in an editable review form before
                anything is written.
              </p>
            </div>

            <div className="space-y-2.5">
              <button
                type="button"
                disabled={!selectedFile || isExtracting}
                onClick={() => void runExtraction({ forceDemo: false })}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-accent-500 px-4 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {isExtracting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    Processing menu...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    {capability.liveVisionConfigured
                      ? "Extract with live vision"
                      : "Process image (Demo extraction)"}
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={isExtracting}
                onClick={() => void runExtraction({ forceDemo: true })}
                className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-cream-300 bg-cream-50 px-4 py-2.5 text-sm font-medium text-charcoal-900 transition-colors hover:border-charcoal-500 hover:bg-cream-200 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Load demo sample menu
              </button>
            </div>
          </div>
        </div>

        {extractError && (
          <div
            role="alert"
            className="mt-4 flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 sm:flex-row sm:items-center sm:justify-between"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <div>
                <p className="font-semibold">
                  {extractErrorWasLive
                    ? "Live vision extraction failed"
                    : "Extraction failed"}
                </p>
                <p className="mt-0.5 text-red-800">{extractError}</p>
              </div>
            </div>
            {extractErrorWasLive && (
              <button
                type="button"
                onClick={openSampleLocally}
                className="shrink-0 rounded-lg border border-red-300 bg-white px-3 py-1.5 text-xs font-semibold text-red-900 hover:bg-red-100"
              >
                Load demo extraction instead
              </button>
            )}
          </div>
        )}
      </section>

      {/* Step 2: Editable Review Form */}
      {reviewDraft && (
        <section
          ref={reviewSectionRef}
          aria-labelledby="review-section-heading"
          className="rounded-2xl border-2 border-accent-400/60 bg-cream-50 p-5 shadow-sm sm:p-7"
        >
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-accent-600">
                  Step 2 &middot; Review &amp; Save
                </p>
                <span
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                    reviewDraft.isLiveAi
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border border-accent-400/50 bg-accent-soft text-accent-600"
                  }`}
                >
                  {reviewDraft.providerLabel}
                </span>
                {isDirty && (
                  <span className="inline-flex items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                    Unsaved changes
                  </span>
                )}
              </div>
              <h2
                id="review-section-heading"
                className="mt-1.5 text-xl font-semibold tracking-tight text-charcoal-900"
              >
                Review extracted weekly menu
              </h2>
              <p className="mt-1 text-xs text-charcoal-500 sm:text-sm">
                {reviewDraft.notice}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setReviewDraft(null);
                setIsDirty(false);
                setSaveError(null);
              }}
              className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-cream-300 bg-cream-100 px-3 py-1.5 text-xs font-medium text-charcoal-700 hover:bg-cream-200"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Close review
            </button>
          </div>

          {reviewDraft.uploadReference && (
            <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-cream-300 bg-cream-100/80 px-3.5 py-2 text-xs text-charcoal-700">
              <span>
                Source image:{" "}
                <strong className="font-medium text-charcoal-900">
                  {reviewDraft.uploadReference.fileName}
                </strong>
              </span>
              <span>{formatBytes(reviewDraft.uploadReference.sizeBytes)}</span>
              <span className="font-mono text-[11px] text-charcoal-500">
                sha256:{reviewDraft.uploadReference.sha256Short}
              </span>
              <span className="text-emerald-700">
                Processed in memory only (not saved to DB)
              </span>
            </div>
          )}

          {/* Menu metadata fields */}
          <div className="mt-5 grid gap-4 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label
                htmlFor="review-menu-title"
                className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700"
              >
                Menu title
              </label>
              <input
                id="review-menu-title"
                type="text"
                value={reviewDraft.title}
                onChange={(e) => updateDraftField("title", e.target.value)}
                maxLength={120}
                className="mt-1.5 w-full rounded-xl border border-cream-300 bg-white px-3.5 py-2 text-sm text-charcoal-900 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="review-week-start"
                className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700"
              >
                Week start date
              </label>
              <input
                id="review-week-start"
                type="date"
                value={reviewDraft.weekStartDate}
                onChange={(e) => handleWeekStartChange(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-cream-300 bg-white px-3.5 py-2 text-sm text-charcoal-900 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20"
              />
            </div>

            <div>
              <label
                htmlFor="review-hostel-scope"
                className="block text-xs font-semibold uppercase tracking-[0.08em] text-charcoal-700"
              >
                Scope
              </label>
              <select
                id="review-hostel-scope"
                value={reviewDraft.hostelBlock ?? "campus"}
                onChange={(e) =>
                  updateDraftField(
                    "hostelBlock",
                    e.target.value === "campus"
                      ? null
                      : (e.target.value as HostelBlock),
                  )
                }
                className="mt-1.5 w-full rounded-xl border border-cream-300 bg-white px-3.5 py-2 text-sm text-charcoal-900 focus:border-accent-500 focus:outline-none focus:ring-2 focus:ring-accent-500/20"
              >
                <option value="campus">Campus-wide (All blocks)</option>
                {HOSTEL_BLOCKS.map((block) => (
                  <option key={block} value={block}>
                    Block {block} only
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Day switcher */}
          <div className="mt-6 space-y-3">
            <div className="flex gap-2 overflow-x-auto pb-1">
              {reviewWeekDates.map((date) => {
                const count = reviewDraft.dishes.filter(
                  (d) => d.mealDate === date,
                ).length;
                const selected = date === reviewDay;
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setReviewDay(date)}
                    className={`flex shrink-0 flex-col items-start rounded-xl border px-3.5 py-2 text-left transition-colors ${
                      selected
                        ? "border-charcoal-900 bg-charcoal-900 text-cream-50"
                        : "border-cream-300 bg-cream-100 text-charcoal-700 hover:border-charcoal-500"
                    }`}
                  >
                    <span className="text-xs font-semibold">
                      {formatWeekdayShort(date)}
                    </span>
                    <span
                      className={`text-[11px] ${
                        selected ? "text-cream-300" : "text-charcoal-500"
                      }`}
                    >
                      {formatShortDate(date)} &middot; {count}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Meal switcher */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-cream-300 bg-cream-100 p-1">
                {MEAL_TYPES.map((meal) => {
                  const count = reviewDraft.dishes.filter(
                    (d) => d.mealDate === reviewDay && d.mealType === meal,
                  ).length;
                  const selected = meal === reviewMeal;
                  return (
                    <button
                      key={meal}
                      type="button"
                      onClick={() => setReviewMeal(meal)}
                      className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? "bg-accent-500 text-white shadow-xs"
                          : "text-charcoal-700 hover:bg-cream-200"
                      }`}
                    >
                      {MEAL_TYPE_LABELS[meal]}{" "}
                      <span className={selected ? "text-white/85" : "text-charcoal-500"}>
                        ({count})
                      </span>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={addDish}
                className="inline-flex items-center gap-1.5 rounded-lg border border-cream-300 bg-white px-3 py-1.5 text-xs font-semibold text-charcoal-900 hover:border-charcoal-500 hover:bg-cream-100"
              >
                <Plus className="h-3.5 w-3.5 text-accent-600" aria-hidden="true" />
                Add dish
              </button>
            </div>
          </div>

          {/* Dish editor rows */}
          <div className="mt-4 space-y-2.5">
            {reviewDishesForSelection.length === 0 ? (
              <div className="rounded-xl border border-dashed border-cream-300 bg-cream-100/60 px-4 py-8 text-center text-sm text-charcoal-500">
                No dishes listed for {formatWeekdayShort(reviewDay)}{" "}
                {MEAL_TYPE_LABELS[reviewMeal]}. Click{" "}
                <strong className="font-semibold text-charcoal-900">
                  Add dish
                </strong>{" "}
                to include one.
              </div>
            ) : (
              reviewDishesForSelection.map((dish) => (
                <div
                  key={dish.clientId}
                  className="grid gap-2.5 rounded-xl border border-cream-300 bg-white p-3 sm:grid-cols-[auto_1fr_140px_auto] sm:items-center"
                >
                  <button
                    type="button"
                    onClick={() => updateDish(dish.clientId, { isVeg: !dish.isVeg })}
                    className="inline-flex w-fit items-center gap-2 rounded-lg border border-cream-300 bg-cream-50 px-2.5 py-2 text-xs font-medium text-charcoal-700 hover:bg-cream-100"
                    title="Toggle Vegetarian / Non-vegetarian"
                  >
                    <DietBadge isVeg={dish.isVeg} />
                    <span>{dish.isVeg ? "Veg" : "Non-veg"}</span>
                  </button>

                  <input
                    type="text"
                    aria-label="Dish name"
                    placeholder="Dish name"
                    value={dish.dishName}
                    onChange={(e) =>
                      updateDish(dish.clientId, { dishName: e.target.value })
                    }
                    maxLength={80}
                    className="w-full rounded-lg border border-cream-300 bg-cream-50/40 px-3 py-2 text-sm text-charcoal-900 focus:border-accent-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent-500/20"
                  />

                  <select
                    aria-label="Dish category"
                    value={dish.category}
                    onChange={(e) =>
                      updateDish(dish.clientId, {
                        category: e.target.value as DishCategory,
                      })
                    }
                    className="w-full rounded-lg border border-cream-300 bg-cream-50/40 px-2.5 py-2 text-xs font-medium text-charcoal-900 focus:border-accent-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-accent-500/20"
                  >
                    {DISH_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {DISH_CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => removeDish(dish.clientId)}
                    aria-label={`Remove ${dish.dishName || "dish"}`}
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-cream-300 text-charcoal-500 transition-colors hover:border-red-300 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>

          {saveError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" aria-hidden="true" />
              <span>{saveError}</span>
            </div>
          )}

          {/* Save bar */}
          <div className="mt-5 flex flex-col gap-3 border-t border-cream-300 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-charcoal-500">
              Total in draft:{" "}
              <strong className="font-semibold text-charcoal-900">
                {reviewDraft.dishes.length} dishes
              </strong>
              . Nothing is saved until you confirm.
            </p>
            <button
              type="button"
              disabled={isSaving || databaseUnavailable}
              onClick={() => void handleSaveMenu()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-500 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-accent-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving weekly menu...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" aria-hidden="true" />
                  Save weekly menu
                </>
              )}
            </button>
          </div>
        </section>
      )}

      {/* Save success toast */}
      {saveSuccess && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
            <span className="font-medium">{saveSuccess}</span>
          </div>
          <Link
            href={`/student?date=${encodeURIComponent(activeDay)}&meal=${encodeURIComponent(activeMeal)}`}
            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
          >
            Rate this meal in Mess Pulse
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      )}

      {/* Step 3: Active Weekly Menu */}
      <section
        aria-labelledby="active-menu-heading"
        className="rounded-2xl border border-cream-300 bg-cream-50 p-5 shadow-xs sm:p-7"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-charcoal-500">
              Active Weekly Menu
            </p>
            <h2
              id="active-menu-heading"
              className="text-xl font-semibold tracking-tight text-charcoal-900"
            >
              {activeMenu ? activeMenu.title : "No saved menu yet"}
            </h2>
            {activeMenu && activeSourceMeta && (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-charcoal-500">
                <span className="inline-flex items-center gap-1 rounded-full border border-cream-300 bg-cream-100 px-2.5 py-0.5 font-medium text-charcoal-700">
                  <CalendarDays className="h-3 w-3" aria-hidden="true" />
                  Week of {formatShortDate(activeMenu.weekStartDate)}
                </span>
                <span className="rounded-full border border-cream-300 bg-cream-100 px-2.5 py-0.5 font-medium text-charcoal-700">
                  {activeMenu.hostelBlock
                    ? `Block ${activeMenu.hostelBlock}`
                    : "Campus-wide"}
                </span>
                <span
                  className={`rounded-full px-2.5 py-0.5 font-medium ${
                    activeSourceMeta.isLiveAi
                      ? "border border-emerald-200 bg-emerald-50 text-emerald-800"
                      : "border border-accent-400/50 bg-accent-soft text-accent-600"
                  }`}
                >
                  {activeSourceMeta.text}
                </span>
                <span>
                  {activeMenu.itemCount} dishes &middot; Updated{" "}
                  {formatUpdatedAt(activeMenu.updatedAt)}
                </span>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {menus.length > 1 && (
              <select
                aria-label="Switch saved weekly menu"
                disabled={isSwitchingMenu}
                value={activeMenu?.id ?? ""}
                onChange={(e) => {
                  const chosen = menus.find((m) => m.id === e.target.value);
                  if (chosen) {
                    void handleSelectSavedMenu(chosen);
                  }
                }}
                className="rounded-xl border border-cream-300 bg-white px-3 py-2 text-xs font-medium text-charcoal-900 focus:border-accent-500 focus:outline-none"
              >
                {menus.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.weekStartDate} &middot;{" "}
                    {m.hostelBlock ? `Block ${m.hostelBlock}` : "Campus"} ({m.itemCount})
                  </option>
                ))}
              </select>
            )}
            <button
              type="button"
              onClick={openActiveMenuInReview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-cream-300 bg-cream-100 px-3.5 py-2 text-xs font-semibold text-charcoal-900 transition-colors hover:border-charcoal-500 hover:bg-cream-200"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              {activeMenu ? "Edit active menu" : "Preview sample menu"}
            </button>
          </div>
        </div>

        {menuLoadError && (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
            <span>{menuLoadError}</span>
          </div>
        )}

        {!activeMenu ? (
          <div className="mt-5 rounded-xl border border-dashed border-cream-300 bg-cream-100/70 p-8 text-center">
            <p className="text-sm font-medium text-charcoal-900">
              No weekly menu has been saved to Postgres yet.
            </p>
            <p className="mt-1 text-xs text-charcoal-500">
              Upload a menu image or load the deterministic demo sample above,
              review it, and click Save weekly menu.
            </p>
            <button
              type="button"
              onClick={openSampleLocally}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-accent-500 px-4 py-2 text-xs font-semibold text-white hover:bg-accent-600"
            >
              Load demo sample menu
            </button>
          </div>
        ) : isSwitchingMenu ? (
          <div className="mt-6 flex items-center justify-center gap-2 py-12 text-sm text-charcoal-500">
            <Loader2 className="h-4 w-4 animate-spin text-accent-500" aria-hidden="true" />
            Loading menu...
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {/* Day pills */}
            <div className="flex gap-2 overflow-x-auto pb-1">
              {activeWeekDates.map((date) => {
                const selected = date === activeDay;
                return (
                  <button
                    key={date}
                    type="button"
                    onClick={() => setActiveDay(date)}
                    className={`flex shrink-0 flex-col items-start rounded-xl border px-3.5 py-2 text-left transition-colors ${
                      selected
                        ? "border-charcoal-900 bg-charcoal-900 text-cream-50"
                        : "border-cream-300 bg-cream-100 text-charcoal-700 hover:border-charcoal-500"
                    }`}
                  >
                    <span className="text-xs font-semibold">
                      {formatWeekdayShort(date)}
                    </span>
                    <span
                      className={`text-[11px] ${
                        selected ? "text-cream-300" : "text-charcoal-500"
                      }`}
                    >
                      {formatShortDate(date)}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Meal tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-cream-300 bg-cream-100 p-1">
                {MEAL_TYPES.map((meal) => {
                  const selected = meal === activeMeal;
                  return (
                    <button
                      key={meal}
                      type="button"
                      onClick={() => setActiveMeal(meal)}
                      className={`rounded-lg px-4 py-1.5 text-xs font-semibold transition-colors ${
                        selected
                          ? "bg-accent-500 text-white shadow-xs"
                          : "text-charcoal-700 hover:bg-cream-200"
                      }`}
                    >
                      {MEAL_TYPE_LABELS[meal]}
                    </button>
                  );
                })}
              </div>

              <Link
                href={`/student?date=${encodeURIComponent(activeDay)}&meal=${encodeURIComponent(activeMeal)}`}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-600 hover:text-accent-500"
              >
                Rate {formatWeekdayShort(activeDay)}{" "}
                {MEAL_TYPE_LABELS[activeMeal]} in Mess Pulse
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {/* Selected meal dishes */}
            {activeDishesForSelection.length === 0 ? (
              <div className="rounded-xl border border-dashed border-cream-300 bg-cream-100/60 px-4 py-8 text-center text-sm text-charcoal-500">
                No dishes saved for {formatWeekdayShort(activeDay)}{" "}
                {MEAL_TYPE_LABELS[activeMeal]}.
              </div>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {activeDishesForSelection.map((dish) => (
                  <li
                    key={dish.id}
                    className="flex items-start justify-between gap-3 rounded-xl border border-cream-300 bg-white p-4"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <div className="mt-0.5">
                        <DietBadge isVeg={dish.isVeg} />
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium leading-snug text-charcoal-900">
                          {dish.dishName}
                        </p>
                        <p className="mt-1 text-xs text-charcoal-500">
                          {dish.isVeg ? "Vegetarian" : "Non-veg"}
                        </p>
                      </div>
                    </div>
                    <CategoryTag category={dish.category} />
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
