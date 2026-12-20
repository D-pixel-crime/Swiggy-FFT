import "server-only";
import crypto from "node:crypto";
import type { MenuSourceLabel, MenuUploadMimeType } from "@/lib/domain";
import {
  extractedMenuDraftSchema,
  type ExtractedMenuDraft,
} from "@/lib/validators/menu-sync";
import { cloneDemoExtractedSample } from "./sample-menu";

export type VisionProviderKey = "gemini" | "openai";

export interface ExtractionCapability {
  liveVisionConfigured: boolean;
  providerKey: VisionProviderKey | null;
  providerLabel: string;
  modelName: string | null;
}

export interface SafeUploadReference {
  fileName: string;
  mimeType: MenuUploadMimeType;
  sizeBytes: number;
  sha256Short: string;
  storageMode: "transient_memory";
}

export interface MenuExtractionResult {
  mode: "demo" | "live_vision";
  isLiveAi: boolean;
  sourceLabel: MenuSourceLabel;
  providerLabel: string;
  notice: string;
  uploadReference: SafeUploadReference | null;
  draft: ExtractedMenuDraft;
}

export class VisionExtractionError extends Error {
  readonly providerLabel: string;

  constructor(providerLabel: string, message: string) {
    super(message);
    this.name = "VisionExtractionError";
    this.providerLabel = providerLabel;
  }
}

const EXTRACTION_PROMPT = [
  "Extract the weekly hostel mess menu from this image into strict JSON.",
  "Return ONLY a JSON object with this exact shape:",
  '{ "title": string, "weekStartDate": "YYYY-MM-DD", "hostelBlock": null | "A" | "B" | "C", "dishes": [ { "mealDate": "YYYY-MM-DD", "mealType": "breakfast" | "lunch" | "dinner", "dishName": string, "category": "main" | "side" | "bread" | "rice" | "beverage" | "dessert", "isVeg": boolean, "displayOrder": number } ] }',
  "If the year/dates are not printed in the image, anchor Monday to 2026-12-21.",
  "Include every readable dish for breakfast, lunch, and dinner across the days shown.",
  "Do not include markdown fences or extra commentary.",
].join("\n");

/**
 * Reports server-side vision configuration using safe metadata only.
 * Never returns API key values or partial key prefixes.
 */
export function getExtractionCapability(): ExtractionCapability {
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  if (geminiKey) {
    const model = process.env.GEMINI_VISION_MODEL?.trim() || "gemini-2.5-flash";
    return {
      liveVisionConfigured: true,
      providerKey: "gemini",
      providerLabel: `Gemini Vision (${model})`,
      modelName: model,
    };
  }

  const openaiKey = process.env.OPENAI_API_KEY?.trim();
  if (openaiKey) {
    const model = process.env.OPENAI_VISION_MODEL?.trim() || "gpt-4o-mini";
    return {
      liveVisionConfigured: true,
      providerKey: "openai",
      providerLabel: `OpenAI Vision (${model})`,
      modelName: model,
    };
  }

  return {
    liveVisionConfigured: false,
    providerKey: null,
    providerLabel: "Demo extraction",
    modelName: null,
  };
}

export function isLiveSourceLabelAllowed(sourceLabel: MenuSourceLabel): boolean {
  if (sourceLabel === "gemini_vision") {
    return Boolean(process.env.GEMINI_API_KEY?.trim());
  }
  if (sourceLabel === "openai_vision") {
    return Boolean(process.env.OPENAI_API_KEY?.trim());
  }
  return true;
}

function buildUploadReference(input: {
  fileName: string;
  mimeType: MenuUploadMimeType;
  bytes: Uint8Array;
}): SafeUploadReference {
  const sha256Short = crypto
    .createHash("sha256")
    .update(input.bytes)
    .digest("hex")
    .slice(0, 12);

  return {
    fileName: input.fileName,
    mimeType: input.mimeType,
    sizeBytes: input.bytes.byteLength,
    sha256Short,
    storageMode: "transient_memory",
  };
}

function extractJsonObject(rawText: string): unknown {
  const trimmed = rawText.trim();
  const fencedMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;
  return JSON.parse(candidate);
}

async function runGeminiExtraction(
  imageBase64: string,
  mimeType: MenuUploadMimeType,
  model: string,
  apiKey: string,
): Promise<ExtractedMenuDraft> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: EXTRACTION_PROMPT },
            { inline_data: { mime_type: mimeType, data: imageBase64 } },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!response.ok) {
    throw new VisionExtractionError(
      `Gemini Vision (${model})`,
      `Vision provider returned HTTP ${response.status}. Check server key/quota or load Demo extraction explicitly.`,
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };
  const rawText = payload.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("\n");

  if (!rawText) {
    throw new VisionExtractionError(
      `Gemini Vision (${model})`,
      "Vision provider returned an empty response.",
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = extractJsonObject(rawText);
  } catch {
    throw new VisionExtractionError(
      `Gemini Vision (${model})`,
      "Vision provider output was not valid JSON.",
    );
  }

  const validated = extractedMenuDraftSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new VisionExtractionError(
      `Gemini Vision (${model})`,
      "Vision provider output did not match the expected weekly menu schema.",
    );
  }
  return validated.data;
}

async function runOpenAiExtraction(
  imageBase64: string,
  mimeType: MenuUploadMimeType,
  model: string,
  apiKey: string,
): Promise<ExtractedMenuDraft> {
  const response = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: EXTRACTION_PROMPT },
            {
              type: "image_url",
              image_url: { url: `data:${mimeType};base64,${imageBase64}` },
            },
          ],
        },
      ],
    }),
  });

  if (!response.ok) {
    throw new VisionExtractionError(
      `OpenAI Vision (${model})`,
      `Vision provider returned HTTP ${response.status}. Check server key/quota or load Demo extraction explicitly.`,
    );
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string | null } }>;
  };
  const rawText = payload.choices?.[0]?.message?.content;

  if (!rawText) {
    throw new VisionExtractionError(
      `OpenAI Vision (${model})`,
      "Vision provider returned an empty response.",
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = extractJsonObject(rawText);
  } catch {
    throw new VisionExtractionError(
      `OpenAI Vision (${model})`,
      "Vision provider output was not valid JSON.",
    );
  }

  const validated = extractedMenuDraftSchema.safeParse(parsedJson);
  if (!validated.success) {
    throw new VisionExtractionError(
      `OpenAI Vision (${model})`,
      "Vision provider output did not match the expected weekly menu schema.",
    );
  }
  return validated.data;
}

/**
 * Extracts a weekly menu from either:
 *  - Mode 1: Deterministic demo extraction (bundled sample result when no vision key is configured
 *    or when explicitly requested via forceDemo).
 *  - Mode 2: Optional real server-side vision extraction when GEMINI_API_KEY or OPENAI_API_KEY is set.
 *
 * Raw image bytes are processed transiently in memory and never persisted to Postgres.
 */
export async function extractMenuFromUpload(input: {
  image?: {
    fileName: string;
    mimeType: MenuUploadMimeType;
    bytes: Uint8Array;
  };
  forceDemo?: boolean;
}): Promise<MenuExtractionResult> {
  const uploadReference = input.image ? buildUploadReference(input.image) : null;
  const capability = getExtractionCapability();

  if (input.forceDemo || !capability.liveVisionConfigured || !input.image) {
    return {
      mode: "demo",
      isLiveAi: false,
      sourceLabel: "demo_extraction",
      providerLabel: "Demo extraction",
      notice: input.forceDemo
        ? "Loaded the bundled deterministic demo sample for editing and review."
        : capability.liveVisionConfigured
          ? "No image uploaded — loaded the bundled deterministic demo sample for review."
          : "No server-side vision API key is configured. Showing deterministic Demo extraction (not live AI). Review and edit before saving.",
      uploadReference,
      draft: cloneDemoExtractedSample(),
    };
  }

  const base64 = Buffer.from(input.image.bytes).toString("base64");

  if (capability.providerKey === "gemini") {
    const apiKey = process.env.GEMINI_API_KEY?.trim() ?? "";
    const model = capability.modelName ?? "gemini-2.5-flash";
    const draft = await runGeminiExtraction(base64, input.image.mimeType, model, apiKey);
    return {
      mode: "live_vision",
      isLiveAi: true,
      sourceLabel: "gemini_vision",
      providerLabel: capability.providerLabel,
      notice: `Extracted via ${capability.providerLabel}. Review every dish before saving to the active menu.`,
      uploadReference,
      draft,
    };
  }

  const apiKey = process.env.OPENAI_API_KEY?.trim() ?? "";
  const model = capability.modelName ?? "gpt-4o-mini";
  const draft = await runOpenAiExtraction(base64, input.image.mimeType, model, apiKey);
  return {
    mode: "live_vision",
    isLiveAi: true,
    sourceLabel: "openai_vision",
    providerLabel: capability.providerLabel,
    notice: `Extracted via ${capability.providerLabel}. Review every dish before saving to the active menu.`,
    uploadReference,
    draft,
  };
}
