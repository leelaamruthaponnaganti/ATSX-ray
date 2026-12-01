import { AnalysisRequestError } from "./validateFile";

export interface PlainTextExtraction {
  text: string;
  pages: number | null;
}

function asUint8Array(bytes: Uint8Array | ArrayBuffer): Uint8Array {
  return bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
}

/** Decode pasted-style files without any native parser or Node-only API. */
export function parsePlainText(input: Uint8Array | ArrayBuffer): PlainTextExtraction {
  const bytes = asUint8Array(input);
  let text: string;

  try {
    if (bytes[0] === 0xff && bytes[1] === 0xfe) {
      text = new TextDecoder("utf-16le").decode(bytes.subarray(2));
    } else if (bytes[0] === 0xfe && bytes[1] === 0xff) {
      text = new TextDecoder("utf-16be").decode(bytes.subarray(2));
    } else {
      const data = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf ? bytes.subarray(3) : bytes;
      try {
        text = new TextDecoder("utf-8", { fatal: true }).decode(data);
      } catch {
        // Legacy Windows exports are common for resumes; keep their accents.
        text = new TextDecoder("windows-1252").decode(data);
      }
    }
  } catch {
    throw new AnalysisRequestError(
      "TEXT_UNREADABLE",
      "We could not decode this text file. Re-save it as UTF-8 TXT or paste the resume text instead.",
      422,
    );
  }

  return { text, pages: null };
}
