import { AnalysisRequestError } from "./validateFile";

export interface PdfExtraction {
  text: string;
  pages: number | null;
}

const MAX_PAGES = 50;
const PARSE_TIMEOUT_MS = 12_000;
const PAGE_NUMBER_LINE = /^\s*(?:page\s*)?\d+\s*(?:of\s*\d+)?\s*$/i;
const ROW_TOLERANCE = 2.5;
const COLUMN_GAP = 24;
const COLUMN_MIN_ROWS = 4;
const COLUMN_MIN_RIGHT_SPREAD = 12;

interface TextPiece {
  text: string;
  x: number;
  end: number;
  y: number;
}

interface TextRow {
  y: number;
  pieces: TextPiece[];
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
 * Rebuild rows from positioned text pieces. This is the part plain
 * `extractText` loses: separate runs of words keep a space, and separate
 * vertical positions become their own row instead of one glued blob.
 */
function buildRows(pieces: TextPiece[]): TextRow[] {
  const rows: TextRow[] = [];
  for (const piece of pieces) {
    const row = rows.find((candidate) => Math.abs(candidate.y - piece.y) <= ROW_TOLERANCE);
    if (row) row.pieces.push(piece);
    else rows.push({ y: piece.y, pieces: [piece] });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows;
}

/** Join one row's pieces left-to-right, keeping a space between separate runs. */
function rowText(pieces: TextPiece[]): string {
  const ordered = [...pieces].sort((a, b) => a.x - b.x);
  let line = "";
  let previousEnd = Number.NEGATIVE_INFINITY;
  for (const piece of ordered) {
    const needsSpace = line !== "" && piece.x - previousEnd > 1.2 && !/\s$/.test(line) && !/^\s/.test(piece.text);
    line += `${needsSpace ? " " : ""}${piece.text}`;
    previousEnd = piece.end;
  }
  return line.replace(/\s+/g, " ").trim();
}

/**
 * Find the x cut between a sidebar and the main body. A real two-column page
 * repeats the same wide horizontal gap on many rows, while a single-column
 * page only has small word spacing plus narrower right-aligned dates.
 */
function detectColumnGutter(rows: TextRow[]): number | null {
  if (rows.length < COLUMN_MIN_ROWS) return null;

  const gaps: { start: number; end: number }[] = [];
  for (const row of rows) {
    const ordered = [...row.pieces].sort((a, b) => a.x - b.x);
    for (let index = 1; index < ordered.length; index += 1) {
      const start = ordered[index - 1].end;
      const end = ordered[index].x;
      if (end - start >= COLUMN_GAP) gaps.push({ start, end });
    }
  }
  if (gaps.length < COLUMN_MIN_ROWS) return null;

  // The gutter is the x position shared by the most wide row gaps.
  const candidates = new Set<number>();
  for (const gap of gaps) {
    candidates.add(gap.start + 0.1);
    candidates.add(gap.end - 0.1);
  }
  let bestX: number | null = null;
  let bestCount = 0;
  for (const x of candidates) {
    const count = gaps.filter((gap) => gap.start < x && x < gap.end).length;
    if (count > bestCount) {
      bestCount = count;
      bestX = x;
    }
  }
  if (bestX === null || bestCount < COLUMN_MIN_ROWS) return null;

  // Right-aligned dates also form a wide gap, but they share one right edge
  // and are mostly years, so they are not a second column of content.
  const rightPieces = rows.flatMap((row) => row.pieces.filter((piece) => piece.x >= bestX));
  if (rightPieces.length < COLUMN_MIN_ROWS) return null;
  const rightEnds = rightPieces.map((piece) => piece.end);
  const rightSpread = Math.max(...rightEnds) - Math.min(...rightEnds);
  const years = rightPieces.filter((piece) => /\b(?:19|20)\d{2}\b/.test(piece.text)).length;
  if (rightSpread < COLUMN_MIN_RIGHT_SPREAD && years * 2 > rightPieces.length) return null;

  // Centre the cut inside the empty band so no line sits near it.
  const leftMax = Math.max(
    Number.NEGATIVE_INFINITY,
    ...rows.flatMap((row) => row.pieces.filter((piece) => piece.end <= bestX).map((piece) => piece.end)),
  );
  const rightMin = Math.min(
    Number.POSITIVE_INFINITY,
    ...rows.flatMap((row) => row.pieces.filter((piece) => piece.x >= bestX).map((piece) => piece.x)),
  );
  return rightMin > leftMax ? (leftMax + rightMin) / 2 : bestX;
}

/**
 * Read rows top-to-bottom. With a detected gutter, each column is emitted as
 * its own block instead of the two columns being merged onto shared lines.
 */
function linesFromRows(rows: TextRow[], gutter: number | null): string[] {
  const lines: string[] = [];
  let leftColumn: string[] = [];
  let rightColumn: string[] = [];
  const flushColumns = () => {
    lines.push(...leftColumn, ...rightColumn);
    leftColumn = [];
    rightColumn = [];
  };

  for (const row of rows) {
    if (gutter === null) {
      const text = rowText(row.pieces);
      if (text) lines.push(text);
      continue;
    }
    const left = row.pieces.filter((piece) => piece.end <= gutter);
    const right = row.pieces.filter((piece) => piece.x >= gutter);
    if (row.pieces.length !== left.length + right.length) {
      // A full-width line (name, banner): keep it in reading order.
      flushColumns();
      const text = rowText(row.pieces);
      if (text) lines.push(text);
      continue;
    }
    if (left.length) leftColumn.push(rowText(left));
    if (right.length) rightColumn.push(rowText(right));
  }
  flushColumns();
  return lines.filter(Boolean);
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

interface PdfLink {
  rect: number[];
  url: string;
}

function linksFromAnnotations(annotations: unknown[]): PdfLink[] {
  const links: PdfLink[] = [];
  for (const raw of annotations) {
    const annotation = raw as { subtype?: unknown; url?: unknown; unsafeUrl?: unknown; rect?: unknown };
    if (annotation.subtype !== "Link") continue;
    const url = typeof annotation.url === "string" ? annotation.url : typeof annotation.unsafeUrl === "string" ? annotation.unsafeUrl : "";
    if (!/^https?:\/\//i.test(url)) continue;
    const rect = Array.isArray(annotation.rect) ? annotation.rect.map(Number) : [];
    if (rect.length !== 4 || rect.some((value) => !Number.isFinite(value))) continue;
    links.push({ rect, url: url.replace(/[),.;]+$/, "") });
  }
  return links;
}

async function pageLines(page: {
  getTextContent: () => Promise<{ items?: unknown[] }>;
  getAnnotations?: () => Promise<unknown[]>;
}): Promise<{ lines: string[]; links: string[] }> {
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
  const rows = buildRows(pieces);
  const links = typeof page.getAnnotations === "function"
    ? linksFromAnnotations(await page.getAnnotations()).map((link) => link.url)
    : [];
  return { lines: cleanPageLines(linesFromRows(rows, detectColumnGutter(rows))), links };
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
    const annotationLinks: string[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await withTimeout(pdf.getPage(pageNumber), PARSE_TIMEOUT_MS);
      const extracted = await withTimeout(pageLines(page), PARSE_TIMEOUT_MS);
      pages.push(extracted.lines);
      for (const link of extracted.links) {
        if (!annotationLinks.some((value) => value.toLowerCase() === link.toLowerCase())) annotationLinks.push(link);
      }
      if (typeof page.cleanup === "function") page.cleanup();
    }

    const cleaned = stripRepeatedPageFurniture(pages);
    const body = cleaned.map((lines) => lines.join("\n")).filter((page) => page.trim()).join("\n\n");
    // Annotation-only links ("Click here") have no visible URL, so they lead the text where the header scans.
    return {
      text: [annotationLinks.join("\n"), body].filter(Boolean).join("\n\n"),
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
