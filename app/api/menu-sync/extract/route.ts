import { NextRequest, NextResponse } from "next/server";
import {
  extractMenuFromUpload,
  getExtractionCapability,
  VisionExtractionError,
} from "@/lib/integrations/menu-extractor";
import {
  validateMenuImageBytes,
  validateMenuImageMetadata,
} from "@/lib/validators/menu-sync";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

  try {
    if (contentType.includes("application/json")) {
      let body: unknown;
      try {
        body = await request.json();
      } catch {
        return NextResponse.json(
          { error: "Invalid JSON payload." },
          { status: 400, headers: { "Cache-Control": "no-store" } },
        );
      }

      const mode =
        typeof body === "object" && body !== null && "mode" in body
          ? (body as { mode?: unknown }).mode
          : undefined;

      if (mode !== "sample") {
        return NextResponse.json(
          { error: "JSON requests only support { mode: \"sample\" }." },
          { status: 400, headers: { "Cache-Control": "no-store" } },
        );
      }

      const result = await extractMenuFromUpload({ forceDemo: true });
      return NextResponse.json(
        { ...result, capability: getExtractionCapability() },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!contentType.includes("multipart/form-data")) {
      return NextResponse.json(
        { error: "Expected multipart/form-data image upload or sample request." },
        { status: 415, headers: { "Cache-Control": "no-store" } },
      );
    }

    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { error: "Could not parse uploaded form data." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const forceDemo = formData.get("mode") === "sample";
    const rawFile = formData.get("image");

    if (forceDemo && !(rawFile instanceof File)) {
      const result = await extractMenuFromUpload({ forceDemo: true });
      return NextResponse.json(
        { ...result, capability: getExtractionCapability() },
        { status: 200, headers: { "Cache-Control": "no-store" } },
      );
    }

    if (!(rawFile instanceof File)) {
      return NextResponse.json(
        { error: "Please attach a JPG, PNG, or WebP menu photo before processing." },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const metaCheck = validateMenuImageMetadata({
      name: rawFile.name,
      type: rawFile.type,
      size: rawFile.size,
    });
    if (!metaCheck.ok) {
      return NextResponse.json(
        { error: metaCheck.error },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    // Transient in-memory processing only: never persist raw image bytes.
    const arrayBuffer = await rawFile.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);

    const bytesCheck = validateMenuImageBytes(metaCheck.mimeType, bytes);
    if (!bytesCheck.ok) {
      return NextResponse.json(
        { error: bytesCheck.error },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }

    const result = await extractMenuFromUpload({
      image: {
        fileName: metaCheck.sanitizedFileName,
        mimeType: bytesCheck.detectedMime,
        bytes,
      },
      forceDemo,
    });

    return NextResponse.json(
      { ...result, capability: getExtractionCapability() },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  } catch (err) {
    if (err instanceof VisionExtractionError) {
      return NextResponse.json(
        {
          error: err.message,
          providerLabel: err.providerLabel,
          isLiveAi: true,
        },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }
    console.error("[menu-sync] Unexpected extraction error");
    return NextResponse.json(
      { error: "Menu extraction failed unexpectedly. Please try again." },
      { status: 500, headers: { "Cache-Control": "no-store" } },
    );
  }
}
