import { NextResponse, type NextRequest } from "next/server";
import { AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, TextRun } from "docx";
import { jsonError, methodNotAllowed, readJsonBody, withApiErrors } from "@/lib/api/response";
import { parseStructuredResume, splitResumeHeader, type ResumeDocument } from "@/lib/enhancement/resumeStructure";
import { buildResumeSections, isResumeTemplateId, type ResumeTemplateId } from "@/lib/enhancement/resumeTemplates";

export const runtime = "nodejs";

const FONT = "Times New Roman";
const RULE = { color: "666666", space: 1, style: BorderStyle.SINGLE, size: 6 };

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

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

function paragraphsForDocument(document: ResumeDocument, templateId: ResumeTemplateId): Paragraph[] {
  const sections = buildResumeSections(document, templateId);
  const paragraphs: Paragraph[] = [];

  for (const section of sections) {
    if (section.key === "header") {
      const header = splitResumeHeader(section.lines);
      if (header.name) {
        paragraphs.push(new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: [new TextRun({ text: header.name, bold: true, size: 36, font: FONT })],
        }));
      }
      paragraphs.push(new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 180 },
        border: { bottom: RULE },
        children: [new TextRun({ text: header.contact, size: 20, color: "444444", font: FONT })],
      }));
      continue;
    }

    paragraphs.push(new Paragraph({
      heading: HeadingLevel.HEADING_2,
      spacing: { before: 120, after: 100 },
      border: { bottom: RULE },
      children: [new TextRun({ text: section.heading ?? "", bold: true, size: 22, font: FONT, allCaps: true })],
    }));

    for (const raw of section.lines) {
      const line = raw.trim();
      if (!line) {
        paragraphs.push(new Paragraph({ text: "", spacing: { after: 60 } }));
        continue;
      }
      if (line.startsWith("- ")) {
        paragraphs.push(new Paragraph({
          text: line.slice(2).trim(),
          bullet: { level: 0 },
          spacing: { after: 40 },
        }));
      } else {
        const labeled = /^([A-Za-z][A-Za-z /&-]{0,35}):\s*(.+)$/.exec(line);
        if (labeled) {
          paragraphs.push(new Paragraph({
            spacing: { after: 60 },
            children: [
              new TextRun({ text: `${labeled[1]}: `, bold: true, size: 22, font: FONT }),
              new TextRun({ text: labeled[2], size: 22, font: FONT }),
            ],
          }));
        } else {
          paragraphs.push(new Paragraph({
            spacing: { after: 60 },
            children: [new TextRun({ text: line, size: 22, font: FONT })],
          }));
        }
      }
    }
  }

  return paragraphs.length ? paragraphs : [new Paragraph({ text: "" })];
}

export async function POST(request: NextRequest) {
  return withApiErrors(
    async () => {
      const body = await readJsonBody(request);
      const parsed = getDocument(body);
      if ("error" in parsed) return parsed.error;

      const doc = new Document({
        styles: {
          default: {
            document: {
              run: { font: FONT, size: 22, color: "222222" },
              paragraph: { spacing: { line: 276 } },
            },
          },
        },
        sections: [{ properties: { page: { margin: { top: 720, right: 720, bottom: 720, left: 720 } } }, children: paragraphsForDocument(parsed.document, parsed.templateId) }],
      });
      const buffer = await Packer.toBuffer(doc);

      return new NextResponse(new Uint8Array(buffer), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${parsed.fileName}.docx"`,
          "Cache-Control": "no-store",
        },
      });
    },
    "Could not generate the Word document.",
  );
}
