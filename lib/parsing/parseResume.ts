import { LIMITS } from "../constants";
import { normalizeText } from "../text/normalize";
import { AnalysisRequestError, validateUpload, type UploadedFile } from "./validateFile";

export const SCANNED_PDF_MESSAGE =
  "Scanned/Image PDF Detected: ATS bots cannot read images. Please upload a text-based PDF or DOCX.";

export interface ParsedDocument {
  rawText: string;
  text: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  pages: number | null;
}

export async function parseResume(file: UploadedFile): Promise<ParsedDocument> {
  const kind = validateUpload(file);
  let extracted: { text: string; pages: number | null };

  // Load the heavy/native parsers only when a file is actually uploaded.
  // This keeps JSON/demo analysis working even if pdf-parse or mammoth cannot
  // be loaded in a serverless runtime, and keeps import failures catchable.
  try {
    if (kind === "pdf") {
      const { parsePdf } = await import("./parsePdf");
      extracted = await parsePdf(file.buffer);
    } else {
      const { parseDocx } = await import("./parseDocx");
      extracted = { text: await parseDocx(file.buffer), pages: null };
    }
  } catch (error) {
    if (error instanceof AnalysisRequestError) throw error;
    throw new AnalysisRequestError(
      "PARSER_UNAVAILABLE",
      "The document parser could not be loaded in this environment. Paste the resume text instead or try again shortly.",
      422,
    );
  }

  const rawText = extracted.text ?? "";

  if (rawText.replace(/\s/g, "").length < LIMITS.scannedPdfThreshold) {
    throw new AnalysisRequestError("NO_SELECTABLE_TEXT", SCANNED_PDF_MESSAGE, 422);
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
    pages: extracted.pages,
  };
}
