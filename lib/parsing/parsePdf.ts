import { AnalysisRequestError } from "./validateFile";

export interface PdfExtraction {
  text: string;
  pages: number | null;
}

const MAX_PAGES = 50;
const PARSE_TIMEOUT_MS = 12_000;

function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    work,
    new Promise<T>((_, reject) => {
      timer = setTimeout(() => reject(new Error("PDF parsing timed out")), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

/**
 * Text-only PDF parsing with unpdf's serverless PDF.js build. No native
 * canvas, worker file, or Node-only import is involved.
 */
export async function parsePdf(input: Uint8Array): Promise<PdfExtraction> {
  let cleanup: (() => Promise<void>) | null = null;

  try {
    // Loaded only for real PDF uploads via parseResume().
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pdf = await withTimeout(
      getDocumentProxy(new Uint8Array(input), { maxImageSize: 16_777_216 }),
      PARSE_TIMEOUT_MS,
    );
    cleanup = () => pdf.destroy();

    if (pdf.numPages > MAX_PAGES) {
      throw new AnalysisRequestError(
        "PDF_TOO_MANY_PAGES",
        "This PDF has too many pages for a resume. Please upload a focused 1–50 page resume.",
        422,
      );
    }

    const result = await withTimeout(extractText(pdf, { mergePages: true }), PARSE_TIMEOUT_MS);
    return {
      text: typeof result.text === "string" ? result.text : "",
      pages: typeof result.totalPages === "number" ? result.totalPages : pdf.numPages,
    };
  } catch (error) {
    if (error instanceof AnalysisRequestError) throw error;
    throw new AnalysisRequestError(
      "PDF_UNREADABLE",
      "We could not read this PDF. It may be password-protected, damaged, or use an unsupported structure. Try exporting it again or paste the resume text instead.",
      422,
    );
  } finally {
    if (cleanup) await cleanup().catch(() => undefined);
  }
}
