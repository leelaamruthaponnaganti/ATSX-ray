import { LIMITS } from "../constants";
import { normalizeText } from "../text/normalize";
import type { SupportedFileKind } from "./fileKind";
import { AnalysisRequestError, validateUpload, type UploadedFile } from "./validateFile";

export const SCANNED_PDF_MESSAGE =
  "Scanned/Image PDF Detected: ATS bots cannot read images. Please upload a text-based PDF or DOCX.";

export interface ParsedDocument {
  rawText: string;
  text: string;
  fileName: string;
  fileType: SupportedFileKind;
  fileSize: number;
  pages: number | null;
}

/**
 * Parses only after validation. Heavy parsers are imported dynamically so a
 * serverless cold start never loads them for JSON/text/demo analysis, and an
 * import failure is converted into a JSON API error.
 */
export async function parseResume(file: UploadedFile): Promise<ParsedDocument> {
  const kind = validateUpload(file);
  let rawText = "";
  let pages: number | null = null;

  try {
    if (kind === "pdf") {
      const { parsePdf } = await import("./parsePdf");
      const extracted = await parsePdf(file.buffer);
      rawText = extracted.text;
      pages = extracted.pages;
    } else if (kind === "docx") {
      const { parseDocx } = await import("./parseDocx");
      const extracted = await parseDocx(file.buffer);
      rawText = extracted.text;
    } else {
      const { parsePlainText } = await import("./parsePlainText");
      rawText = parsePlainText(file.buffer).text;
    }
  } catch (error) {
    if (error instanceof AnalysisRequestError) throw error;
    throw new AnalysisRequestError(
      "PARSER_UNAVAILABLE",
      "The document parser could not be loaded in this environment. Paste the resume text instead or try again shortly.",
      422,
    );
  }

  if (rawText.replace(/\s/g, "").length < LIMITS.scannedPdfThreshold) {
    if (kind === "pdf") {
      // Keep the exact user-facing scanned guard unchanged.
      throw new AnalysisRequestError("NO_SELECTABLE_TEXT", SCANNED_PDF_MESSAGE, 422);
    }
    throw new AnalysisRequestError(
      "NO_SELECTABLE_TEXT",
      "We could not extract selectable text from this file. Paste the resume text instead.",
      422,
    );
  }

  const text = normalizeText(rawText);
  if (text.trim().length < LIMITS.minResumeChars) {
    throw new AnalysisRequestError(
      "RESUME_TOO_SHORT",
      "We extracted only a small amount of text from this file. Please check the file or paste the full resume text instead.",
      422,
    );
  }

  return {
    rawText,
    text,
    fileName: file.name,
    fileType: kind,
    fileSize: file.size,
    pages,
  };
}
