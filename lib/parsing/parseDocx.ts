import { normalizeText } from "../text/normalize";
import { AnalysisRequestError } from "./validateFile";

export interface DocxExtraction {
  text: string;
  pages: number | null;
}

/** Mammoth is pure JS and has browser/Node builds; no native parser is used. */
export async function parseDocx(input: Uint8Array): Promise<DocxExtraction> {
  try {
    // Loaded only for real DOCX uploads via parseResume(). The Node build
    // expects a Buffer; the browser fallback uses Mammoth's arrayBuffer form.
    const mammoth = (await import("mammoth")).default;
    const result = await mammoth.extractRawText({ buffer: Buffer.from(input) });
    return { text: normalizeText(result.value ?? ""), pages: null };
  } catch {
    throw new AnalysisRequestError(
      "DOCX_UNREADABLE",
      "We could not read this DOCX. It may be corrupted or use an unsupported format. Try saving as .docx again or paste the resume text instead.",
      422,
    );
  }
}
