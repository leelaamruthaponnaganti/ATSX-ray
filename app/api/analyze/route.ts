import type { NextRequest } from "next/server";
import { jsonOk, methodNotAllowed, readJsonBody, withApiErrors } from "@/lib/api/response";
import { analyzeResume } from "@/lib/analysis";
import { LIMITS } from "@/lib/constants";
import { parseResume } from "@/lib/parsing/parseResume";
import { AnalysisRequestError } from "@/lib/parsing/validateFile";

export const runtime = "nodejs";
export const maxDuration = 60;

interface JsonBody {
  resumeText?: unknown;
  jobDescription?: unknown;
  fileName?: unknown;
  fileType?: unknown;
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;

export async function POST(request: NextRequest) {
  return withApiErrors(
    async () => {
      const contentType = request.headers.get("content-type") ?? "";
      let resumeText = "";
      let rawText = "";
      let jobDescription = "";
      let fileName: string | undefined;
      let fileType: string | undefined;
      let fileSize: number | undefined;
      let pages: number | null = null;

      if (contentType.includes("application/json")) {
        const body = (await readJsonBody(request)) as JsonBody;
        jobDescription = typeof body.jobDescription === "string" ? body.jobDescription : "";
        resumeText = typeof body.resumeText === "string" ? body.resumeText : "";
        rawText = resumeText;
        fileName = typeof body.fileName === "string" ? body.fileName : undefined;
        fileType = typeof body.fileType === "string" ? body.fileType : undefined;
        fileSize = Buffer.byteLength(resumeText, "utf8");

        if (resumeText.trim().length < LIMITS.minResumeChars) {
          throw new AnalysisRequestError(
            "RESUME_TOO_SHORT",
            "Please paste at least 80 characters of resume text, or upload a PDF, DOCX, or TXT file.",
            400,
          );
        }
      } else if (contentType.includes("multipart/form-data")) {
        const formData = await request.formData();
        const upload = formData.get("resume");
        const description = formData.get("jobDescription");
        jobDescription = typeof description === "string" ? description : "";

        if (!(upload instanceof File)) {
          throw new AnalysisRequestError(
            "MISSING_RESUME",
            "Please upload a PDF, DOCX, or TXT resume before analyzing.",
            400,
          );
        }

        const buffer = Buffer.from(await upload.arrayBuffer());
        const parsed = await parseResume({
          name: upload.name,
          type: upload.type,
          size: upload.size,
          buffer,
        });
        resumeText = parsed.text;
        rawText = parsed.rawText;
        fileName = parsed.fileName;
        fileType = parsed.fileType;
        fileSize = parsed.fileSize;
        pages = parsed.pages;
      } else {
        throw new AnalysisRequestError(
          "UNSUPPORTED_CONTENT_TYPE",
          "Send the resume as JSON text or a multipart PDF, DOCX, or TXT upload.",
          415,
        );
      }

      if (jobDescription.trim().length < LIMITS.minJobDescriptionChars) {
        throw new AnalysisRequestError(
          "JD_TOO_SHORT",
          "Please provide a job description with at least 40 characters so we can identify real requirements.",
          400,
        );
      }

      // Deterministic engine only: no network call, no key and no timeout risk
      // on Vercel. Optional AI assistance remains in /api/enhance.
      const result = analyzeResume({
        resumeText,
        rawText,
        jobDescription,
        fileName,
        fileType,
        fileSize,
        pages,
      });

      return jsonOk(result);
    },
    "We could not analyze this resume. Please try again.",
  );
}
