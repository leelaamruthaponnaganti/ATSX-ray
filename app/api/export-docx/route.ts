import { NextResponse, type NextRequest } from "next/server";
import { jsonError, methodNotAllowed, readJsonBody, withApiErrors } from "@/lib/api/response";
import { Document, HeadingLevel, Packer, Paragraph } from "docx";

export const runtime = "nodejs";

const HEADINGS = new Set(["SUMMARY", "TECHNICAL SKILLS", "PERSONAL SKILLS", "EXPERIENCE", "PROJECTS", "EDUCATION", "CERTIFICATIONS"]);

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

export async function POST(request: NextRequest) {
  return withApiErrors(
    async () => {
      const body = await readJsonBody(request);
      const text = typeof body.text === "string" ? body.text.replace(/\r\n?/g, "\n").trim() : "";
      if (text.length < 20) {
        return jsonError("EMPTY_RESUME", "Generate or edit a tailored resume before exporting.", 400);
      }

      const children = text.split("\n").map((line) => {
        const clean = line.trimEnd();
        const upper = clean.trim().toUpperCase();
        if (HEADINGS.has(upper)) {
          return new Paragraph({ text: upper, heading: HeadingLevel.HEADING_2, spacing: { before: 220, after: 120 } });
        }
        if (!clean.trim()) return new Paragraph({ text: "", spacing: { after: 60 } });
        return new Paragraph({ text: clean, spacing: { after: 100 } });
      });

      const document = new Document({
        creator: "ATSXray",
        title: "Tailored ATS Resume",
        sections: [{ children }],
      });
      const buffer = await Packer.toBuffer(document);

      const rawName = typeof body.fileName === "string" && body.fileName.trim() ? body.fileName.trim() : "tailored-resume";
      const safeName = rawName
        .replace(/\.docx$/i, "")
        .replace(/[^a-zA-Z0-9._-]+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 80) || "tailored-resume";

      return new NextResponse(new Uint8Array(buffer), {
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
          "Content-Disposition": `attachment; filename="${safeName}.docx"`,
          "Cache-Control": "no-store",
        },
      });
    },
    "We could not create the Word document. Please try again.",
  );
}
