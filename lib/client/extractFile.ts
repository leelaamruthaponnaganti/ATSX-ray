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

const MAX_PDF_PAGES = 50;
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
      const { extractText, getDocumentProxy } = await import("unpdf");
      const pdf = await withTimeout(
        getDocumentProxy(toArrayBuffer(bytes), { maxImageSize: 16_777_216 }),
        CLIENT_TIMEOUT_MS,
      );
      try {
        if (pdf.numPages > MAX_PDF_PAGES) {
          throw new Error("This PDF has too many pages for a resume. Use a focused 1–50 page file.");
        }
        const result = await withTimeout(extractText(pdf, { mergePages: true }), CLIENT_TIMEOUT_MS);
        rawText = typeof result.text === "string" ? result.text : "";
        pages = result.totalPages;
      } finally {
        await pdf.destroy().catch(() => undefined);
      }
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
