import { NextResponse, type NextRequest } from "next/server";
import { jsonError, methodNotAllowed, readJsonBody, withApiErrors } from "@/lib/api/response";
import { parseStructuredResume, type ResumeDocument } from "@/lib/enhancement/resumeStructure";
import { buildResumeSections, isResumeTemplateId, type ResumeTemplateId } from "@/lib/enhancement/resumeTemplates";

export const runtime = "nodejs";

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

type FontKey = "regular" | "bold";

function cleanFileName(name: string): string {
  const safe = name.replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "");
  return (safe || "tailored-resume").slice(0, 120);
}

function getDocument(body: unknown): { document: ResumeDocument; templateId: ResumeTemplateId; fileName: string } | { error: NextResponse } {
  if (!body || typeof body !== "object") return { error: jsonError("BAD_REQUEST", "Request body must be a JSON object.", 400) };
  const record = body as Record<string, unknown>;
  const templateId = isResumeTemplateId(record.templateId) ? record.templateId : "classic-ats";
  const fileName = typeof record.fileName === "string" ? cleanFileName(record.fileName) : "tailored-resume";
  if (record.document && typeof record.document === "object") {
    return { document: record.document as ResumeDocument, templateId, fileName };
  }
  const text = typeof record.text === "string" ? record.text.replace(/\r\n?/g, "\n").trim() : "";
  if (text.length < 20) {
    return { error: jsonError("BAD_REQUEST", "text must be at least 20 characters.", 400) };
  }
  return { document: parseStructuredResume(text), templateId, fileName };
}

function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[^\x20-\x7E]/g, (ch) => {
      // basic latin-1 fallback for common punctuation
      const map: Record<string, string> = { "•": "-", "—": "-", "–": "-", "’": "'", "“": '"', "”": '"', "é": "e" };
      return map[ch] ?? "?";
    });
}

function approxWidth(text: string, size: number): number {
  // Helvetica average width approximation (good enough for clean ATS layout)
  return text.length * size * 0.52;
}

function wrapText(text: string, size: number, maxWidth: number): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [""];
  const words = clean.split(" ");
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (approxWidth(next, size) <= maxWidth) {
      current = next;
    } else {
      if (current) lines.push(current);
      // hard-break very long tokens
      if (approxWidth(word, size) > maxWidth) {
        let chunk = "";
        for (const char of word) {
          const candidate = chunk + char;
          if (approxWidth(candidate, size) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = char;
          } else chunk = candidate;
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines.length ? lines : [""];
}

interface PdfLine { text: string; x: number; y: number; size: number; font: FontKey; }

function layoutDocument(document: ResumeDocument, templateId: ResumeTemplateId): PdfLine[] {
  const sections = buildResumeSections(document, templateId);
  const pageW = 612;
  const pageH = 792;
  const marginX = 54;
  const marginTop = 52;
  const marginBottom = 52;
  const contentW = pageW - marginX * 2;
  let y = pageH - marginTop;
  let page = 0;
  const lines: PdfLine[] = [];

  const ensure = (needed: number) => {
    if (y - needed < marginBottom) {
      page += 1;
      y = pageH - marginTop;
    }
  };
  const yPos = () => y - page * pageH;
  const push = (text: string, opts: { x?: number; size: number; font: FontKey; leading: number; indent?: number; maxWidth?: number }) => {
    const maxWidth = (opts.maxWidth ?? contentW) - (opts.indent ?? 0);
    for (const wrapped of wrapText(text, opts.size, Math.max(80, maxWidth))) {
      ensure(opts.leading);
      lines.push({ text: wrapped, x: (opts.x ?? marginX) + (opts.indent ?? 0), y: yPos(), size: opts.size, font: opts.font });
      y -= opts.leading;
    }
  };

  for (const section of sections) {
    if (section.key === "header") {
      const [name, ...rest] = section.lines;
      if (name) push(name.toUpperCase(), { size: 18, font: "bold", leading: 22 });
      if (rest.length) push(rest.join(" | "), { size: 9.5, font: "regular", leading: 13 });
      y -= 4;
      continue;
    }

    push((section.heading ?? "").toUpperCase(), { size: 11, font: "bold", leading: 15 });
    // simple rule line
    ensure(6);
    lines.push({ text: "__RULE__", x: marginX, y: yPos() + 10, size: 0, font: "regular" });
    y -= 2;

    for (const raw of section.lines) {
      const line = raw.trim();
      if (!line) { y -= 6; continue; }
      if (line.startsWith("- ")) {
        push("•", { size: 10, font: "regular", leading: 0, indent: 0, maxWidth: 10 });
        // rewrite last bullet glyph position by adding text line manually
        const bullet = lines.pop();
        const bulletY = bullet?.y ?? yPos();
        const textLines = wrapText(line.slice(2).trim(), 10, contentW - 14);
        for (let i = 0; i < textLines.length; i++) {
          ensure(13);
          if (i === 0) lines.push({ text: "•", x: marginX + 2, y: yPos(), size: 10, font: "regular" });
          lines.push({ text: textLines[i], x: marginX + 14, y: yPos(), size: 10, font: "regular" });
          y -= 13;
        }
        void bulletY;
      } else {
        const labeled = /^([A-Za-z][A-Za-z /&-]{0,35}):\s*(.+)$/.exec(line);
        if (labeled) {
          const prefix = `${labeled[1]}: `;
          const prefixW = Math.min(contentW * 0.45, approxWidth(prefix, 10) + 2);
          const wrapped = wrapText(line, 10, contentW);
          for (let i = 0; i < wrapped.length; i++) {
            ensure(13);
            const wline = wrapped[i];
            if (i === 0 && wline.startsWith(prefix)) {
              lines.push({ text: prefix, x: marginX, y: yPos(), size: 10, font: "bold" });
              lines.push({ text: wline.slice(prefix.length), x: marginX + prefixW, y: yPos(), size: 10, font: "regular" });
            } else {
              // For wrapped labeled lines, just render plainly (keeps layout safe)
              lines.push({ text: wline, x: marginX + (i === 0 ? 0 : prefixW), y: yPos(), size: 10, font: "regular" });
            }
            y -= 13;
          }
        } else {
          push(line, { size: 10, font: "regular", leading: 13 });
        }
      }
    }
    y -= 6;
  }

  return lines;
}

function buildPdf(document: ResumeDocument, templateId: ResumeTemplateId): Buffer {
  const allLines = layoutDocument(document, templateId);
  const pageHeight = 792;
  const pages: PdfLine[][] = [];
  for (const line of allLines) {
    const pageIndex = Math.max(0, Math.floor((pageHeight - 52 - line.y) / pageHeight));
    // layout already placed by absolute y adjusted per page; easier: recompute by y ranges
  }
  // Simpler: split by stored y being relative to page top chunk
  const byPage = new Map<number, PdfLine[]>();
  for (const line of allLines) {
    // y was encoded as (y_on_page - page*pageHeight). Recover page.
    const p = Math.floor((pageHeight - 52 - line.y) / pageHeight + 0.0001);
    const page = Math.max(0, p);
    const list = byPage.get(page) ?? [];
    // convert back to page-local y
    list.push({ ...line, y: line.y + page * pageHeight });
    byPage.set(page, list);
  }
  const pageCount = Math.max(1, ...[...byPage.keys()].map((k) => k + 1));
  for (let i = 0; i < pageCount; i++) pages.push(byPage.get(i) ?? []);

  const objects: string[] = [];
  const fontRegularId = 3;
  const fontBoldId = 4;
  const pageObjectIds: number[] = [];

  // Placeholder objects: 1 catalog, 2 pages
  objects.push("<< /Type /Catalog /Pages 2 0 R >>"); // 1
  objects.push(""); // 2 pages, filled later
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"); // 3
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>"); // 4

  for (let i = 0; i < pages.length; i++) {
    const pageLines = pages[i];
    const contentParts: string[] = [];
    for (const line of pageLines) {
      if (line.text === "__RULE__") {
        contentParts.push(`q 0.75 G 54 ${line.y.toFixed(2)} 504 0.5 re f Q`);
        continue;
      }
      const font = line.font === "bold" ? "/F2" : "/F1";
      contentParts.push(`BT ${font} ${line.size} Tf 1 0 0 1 ${line.x.toFixed(2)} ${line.y.toFixed(2)} Tm (${escapePdfText(line.text)}) Tj ET`);
    }
    const stream = contentParts.join("\n");
    const contentId = objects.length + 1;
    objects.push(`<< /Length ${Buffer.byteLength(stream, "latin1")} >>\nstream\n${stream}\nendstream`);
    const pageId = objects.length + 1;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`);
    pageObjectIds.push(pageId);
  }

  objects[1] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjectIds.length} >>`;

  let pdf = "%PDF-1.4\n%\xFF\xFF\xFF\xFF\n";
  const offsets: number[] = [0];
  for (let i = 0; i < objects.length; i++) {
    offsets.push(Buffer.byteLength(pdf, "latin1"));
    pdf += `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
  }
  const xrefOffset = Buffer.byteLength(pdf, "latin1");
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, "latin1");
}

export async function POST(request: NextRequest) {
  return withApiErrors(
    async () => {
      const body = await readJsonBody(request);
      const parsed = getDocument(body);
      if ("error" in parsed) return parsed.error;
      const pdf = buildPdf(parsed.document, parsed.templateId);
      return new NextResponse(new Uint8Array(pdf), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename="${parsed.fileName}.pdf"`,
          "Cache-Control": "no-store",
        },
      });
    },
    "Could not generate the PDF document.",
  );
}
