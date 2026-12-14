import { AnalysisRequestError } from "./validateFile";

export interface PdfExtraction {
  text: string;
  pages: number | null;
}

const MAX_PAGES = 50;
const PARSE_TIMEOUT_MS = 12_000;
const PAGE_NUMBER_LINE = /^\s*(?:page\s*)?\d+\s*(?:of\s*\d+)?\s*$/i;
const ROW_TOLERANCE = 2.5;

interface TextPiece {
  text: string;
  x: number;
  end: number;
  y: number;
}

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
 * Rebuild lines from positioned text pieces. This is the part plain
 * `extractText` loses: separate runs of words keep a space, and separate
 * vertical positions become their own line instead of one glued blob.
 */
function linesFromPieces(pieces: TextPiece[]): string[] {
  const rows: { y: number; pieces: TextPiece[] }[] = [];
  for (const piece of pieces) {
    const row = rows.find((candidate) => Math.abs(candidate.y - piece.y) <= ROW_TOLERANCE);
    if (row) row.pieces.push(piece);
    else rows.push({ y: piece.y, pieces: [piece] });
  }
  rows.sort((a, b) => b.y - a.y);

  return rows
    .map((row) => {
      const ordered = [...row.pieces].sort((a, b) => a.x - b.x);
      let line = "";
      let previousEnd = Number.NEGATIVE_INFINITY;
      for (const piece of ordered) {
        const needsSpace = line !== "" && piece.x - previousEnd > 1.2 && !/\s$/.test(line) && !/^\s/.test(piece.text);
        line += `${needsSpace ? " " : ""}${piece.text}`;
        previousEnd = piece.end;
      }
      return line.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean);
}

/** Rebuild readable lines from a page's text without touching real content. */
function cleanPageLines(lines: string[]): string[] {
  const kept = lines
    .map((line) => line.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim())
    .filter((line) => line && !PAGE_NUMBER_LINE.test(line));
  // Re-join words split across a line break ("manage-\nment").
  const joined: string[] = [];
  for (const line of kept) {
    const previous = joined[joined.length - 1];
    if (previous && /[A-Za-z]-$/.test(previous) && /^[a-z]/.test(line)) {
      joined[joined.length - 1] = `${previous.slice(0, -1)}${line}`;
      continue;
    }
    joined.push(line);
  }
  return joined;
}

/** Page 1 header/footer lines that repeat on every page are running furniture, not content. */
function stripRepeatedPageFurniture(pages: string[][]): string[][] {
  if (pages.length < 2) return pages;
  const edgeLines = new Set([...(pages[0].slice(0, 1)), ...(pages[0].slice(-1))].map((line) => line.toLowerCase()));
  return pages.map((lines, index) => {
    if (index === 0) return lines;
    const next = [...lines];
    while (next.length > 0 && edgeLines.has(next[0].toLowerCase())) next.shift();
    while (next.length > 0 && edgeLines.has(next[next.length - 1].toLowerCase())) next.pop();
    return next;
  });
}

async function pageLines(page: {
  getTextContent: () => Promise<{ items?: unknown[] }>;
}): Promise<string[]> {
  const content = await page.getTextContent();
  const pieces: TextPiece[] = [];
  for (const raw of content.items ?? []) {
    const item = raw as { str?: unknown; transform?: unknown; width?: unknown };
    const text = typeof item.str === "string" ? item.str : "";
    if (!text.trim()) continue;
    const transform = Array.isArray(item.transform) ? item.transform.map(Number) : [];
    const x = Number.isFinite(transform[4]) ? transform[4] : 0;
    const y = Number.isFinite(transform[5]) ? transform[5] : 0;
    const fontWidth = Math.abs(transform[0]) || 10;
    const width = typeof item.width === "number" && item.width > 0 ? item.width : text.length * fontWidth * 0.5;
    pieces.push({ text, x, end: x + width, y });
  }
  return cleanPageLines(linesFromPieces(pieces));
}

/**
 * Text-only PDF parsing with unpdf's serverless PDF.js build. No native
 * canvas, worker file, or Node-only import is involved.
 */
export async function parsePdf(input: Uint8Array): Promise<PdfExtraction> {
  let cleanup: (() => Promise<void>) | null = null;

  try {
    // Loaded only for real PDF uploads via parseResume().
    const { getDocumentProxy } = await import("unpdf");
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

    const pages: string[][] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await withTimeout(pdf.getPage(pageNumber), PARSE_TIMEOUT_MS);
      pages.push(await withTimeout(pageLines(page), PARSE_TIMEOUT_MS));
      if (typeof page.cleanup === "function") page.cleanup();
    }

    const cleaned = stripRepeatedPageFurniture(pages);
    return {
      text: cleaned.map((lines) => lines.join("\n")).filter((page) => page.trim()).join("\n\n"),
      pages: pdf.numPages,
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
