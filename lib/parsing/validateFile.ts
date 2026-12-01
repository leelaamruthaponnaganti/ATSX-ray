import { LIMITS } from "../constants";
import { detectFileKind, type SupportedFileKind } from "./fileKind";

export class AnalysisRequestError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly status: number,
  ) {
    super(message);
    this.name = "AnalysisRequestError";
  }
}

export interface UploadedFile {
  name: string;
  type: string;
  size: number;
  buffer: Uint8Array;
}

export function validateUpload(file: UploadedFile): SupportedFileKind {
  const byteLength = file.buffer.byteLength;
  if (file.size === 0 || byteLength === 0) {
    throw new AnalysisRequestError(
      "EMPTY_FILE",
      "This file is empty. Please export your resume again and retry.",
      400,
    );
  }

  if (file.size > LIMITS.maxFileBytes || byteLength > LIMITS.maxFileBytes) {
    throw new AnalysisRequestError(
      "FILE_TOO_LARGE",
      "That file is over 10 MB. Please upload a smaller PDF, DOCX, or TXT file (or paste the text instead).",
      413,
    );
  }

  const kind = detectFileKind({ name: file.name, type: file.type, bytes: file.buffer });
  if (kind !== "unsupported") return kind;

  throw new AnalysisRequestError(
    "UNSUPPORTED_FILE",
    "Only selectable-text PDF, DOCX, and plain-text files are supported. Please export your resume as PDF, DOCX, or TXT, or paste the text instead.",
    415,
  );
}
