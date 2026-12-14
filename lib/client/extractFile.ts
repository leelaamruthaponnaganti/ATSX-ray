import { detectFileKind, type SupportedFileKind } from "@/lib/parsing/fileKind";
import { parsePlainText } from "@/lib/parsing/parsePlainText";
import { normalizeText } from "@/lib/text/normalize";

export interface ClientExtractedFile {
  text: string;
  fileName: string;
  fileType: SupportedFileKind;
  fileSize: number;
  pages: number | null;
}

const CLIENT_TIMEOUT_MS = 12_000;

function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Document extraction timed out")), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

/**
 * Last-resort browser extraction. These imports are dynamic so the normal
 * server path does not add them to the initial page bundle.
 */
export async function extractFileOnClient(file: File): Promise<ClientExtractedFile> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const kind = detectFileKind({ name: file.name, type: file.type, bytes });

  if (kind === "unsupported") {
    throw new Error("This file format cannot be read in the browser. Paste the resume text instead.");
  }

  let rawText = "";
  let pages: number | null = null;

  try {
    if (kind === "text") {
      rawText = parsePlainText(bytes).text;
    } else if (kind === "pdf") {
      // Same layout-aware extractor as the server so browser fallback keeps line breaks.
      const { parsePdf } = await import("@/lib/parsing/parsePdf");
      const extracted = await withTimeout(parsePdf(bytes), CLIENT_TIMEOUT_MS);
      rawText = extracted.text;
      pages = extracted.pages;
    } else {
      const mammoth = (await import("mammoth")).default;
      const result = await withTimeout(
        mammoth.extractRawText({ arrayBuffer: toArrayBuffer(bytes) }),
        CLIENT_TIMEOUT_MS,
      );
      rawText = result.value ?? "";
    }
  } catch (error) {
    if (error instanceof Error && /too many pages/i.test(error.message)) throw error;
    throw new Error("Browser-side extraction also failed. Paste the resume text instead.");
  }

  return {
    text: normalizeText(rawText),
    fileName: file.name,
    fileType: kind,
    fileSize: file.size,
    pages,
  };
}
