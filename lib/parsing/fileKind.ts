/**
 * Shared, dependency-free file detection used by both the browser and the
 * server. MIME types are treated only as hints: magic bytes and the DOCX
 * package entry are the source of truth, so a renamed or mislabeled file
 * cannot reach the wrong parser.
 */
export type SupportedFileKind = "pdf" | "docx" | "text" | "unsupported";

export interface FileSignatureInput {
  name: string;
  type?: string;
  bytes: Uint8Array;
}

const PDF_HEADER = "%PDF-";
const ZIP_MAGIC = [0x50, 0x4b, 0x03, 0x04] as const;
const DOCX_ENTRY = "word/document.xml";
const TEXT_EXTENSIONS = new Set(["txt", "text", "md", "markdown"]);

export function getFileExtension(name: string): string {
  const clean = name.trim().toLowerCase();
  const dot = clean.lastIndexOf(".");
  return dot >= 0 && dot < clean.length - 1 ? clean.slice(dot + 1) : "";
}

function matchesAt(bytes: Uint8Array, index: number, pattern: readonly number[] | string): boolean {
  if (index < 0 || index + (typeof pattern === "string" ? pattern.length : pattern.length) > bytes.length) return false;

  if (typeof pattern === "string") {
    for (let offset = 0; offset < pattern.length; offset += 1) {
      if (bytes[index + offset] !== pattern.charCodeAt(offset)) return false;
    }
    return true;
  }

  for (let offset = 0; offset < pattern.length; offset += 1) {
    if (bytes[index + offset] !== pattern[offset]) return false;
  }
  return true;
}

function hasPdfHeader(bytes: Uint8Array): boolean {
  // The PDF spec permits leading bytes before the header; accept it anywhere
  // in the first KiB but not later in an unrelated binary file.
  const limit = Math.min(bytes.length, 1024);
  for (let index = 0; index <= limit - PDF_HEADER.length; index += 1) {
    if (matchesAt(bytes, index, PDF_HEADER)) return true;
  }
  return false;
}

function hasZipMagic(bytes: Uint8Array): boolean {
  return matchesAt(bytes, 0, ZIP_MAGIC);
}

function containsAsciiIgnoreCase(bytes: Uint8Array, needle: string): boolean {
  if (!needle) return true;
  let matched = 0;

  for (let index = 0; index < bytes.length; index += 1) {
    const byte = bytes[index];
    const folded = byte >= 65 && byte <= 90 ? byte + 32 : byte;
    if (folded === needle.charCodeAt(matched)) {
      matched += 1;
      if (matched === needle.length) return true;
    } else {
      // Restart at the current byte when it could begin a new match.
      matched = folded === needle.charCodeAt(0) ? 1 : 0;
    }
  }
  return false;
}

function looksLikeText(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 8192);
  for (let index = 0; index < limit; index += 1) {
    // NUL bytes are a strong signal of a binary format or UTF-16 without BOM.
    if (bytes[index] === 0) return false;
  }
  return true;
}

export function detectFileKind({ name, bytes }: FileSignatureInput): SupportedFileKind {
  const extension = getFileExtension(name);

  if (extension === "pdf") {
    return hasPdfHeader(bytes) ? "pdf" : "unsupported";
  }

  if (extension === "docx") {
    if (!hasZipMagic(bytes)) return "unsupported";
    // Every real DOCX package contains this uncompressed entry name in a
    // local file header or the central directory.
    return containsAsciiIgnoreCase(bytes, DOCX_ENTRY) ? "docx" : "unsupported";
  }

  if (TEXT_EXTENSIONS.has(extension)) {
    return looksLikeText(bytes) ? "text" : "unsupported";
  }

  return "unsupported";
}
