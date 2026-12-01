/** Recoverable errors where a browser-side parser retry may still succeed. */
export const RECOVERABLE_PARSER_CODES = new Set([
  "PDF_UNREADABLE",
  "DOCX_UNREADABLE",
  "PARSER_UNAVAILABLE",
]);

export class ApiResponseError extends Error {
  constructor(
    public readonly code: string,
    public readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiResponseError";
  }
}

function isJsonContentType(contentType: string): boolean {
  return /(?:^|;)\s*application\/(?:[\w.+-]+\+)?json\b/i.test(contentType);
}

function isDocxContentType(contentType: string): boolean {
  return contentType.toLowerCase().includes("wordprocessingml.document");
}

function sample(text: string): string {
  return text.replace(/\s+/g, " ").trim().slice(0, 140);
}

/**
 * Safely read a JSON API response. Empty, HTML, and malformed responses all
 * produce actionable messages instead of the browser's opaque JSON error.
 */
export async function readJsonResponse<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  const text = await response.text();

  if (!isJsonContentType(contentType)) {
    const detail = sample(text);
    throw new Error(
      response.ok
        ? `The server returned ${contentType || "an unknown content type"} instead of JSON.${detail ? ` Details: ${detail}` : " Please retry."}`
        : `Request failed (${response.status}). ${detail || "The server did not return a readable error. Please retry."}`,
    );
  }

  if (!text.trim()) {
    throw new Error(
      response.ok
        ? "The server returned an empty response. Please retry in a moment."
        : `The server returned ${response.status}${response.statusText ? ` ${response.statusText}` : ""} with no details. Please retry in a moment.`,
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(text);
  } catch {
    const detail = sample(text);
    throw new Error(
      response.ok
        ? `The server returned an invalid JSON response.${detail ? ` Details: ${detail}` : " Please retry."}`
        : `Request failed (${response.status}). ${detail || "Please retry."}`,
    );
  }

  if (!response.ok) {
    const error = (payload as { error?: { message?: string; code?: string } } | null)?.error;
    throw new ApiResponseError(
      error?.code ?? "REQUEST_FAILED",
      response.status,
      error?.message ?? `Request failed with status ${response.status}. Please try again.`,
    );
  }

  return payload as T;
}

/** For binary endpoints such as DOCX export: parse error JSON, otherwise return the blob. */
export async function readBlobResponse(response: Response): Promise<Blob> {
  if (!response.ok) {
    // A well-behaved API error is JSON; readJsonResponse will throw its
    // message on our behalf.
    await readJsonResponse<never>(response);
    throw new Error(`Export failed with status ${response.status}. Please try again.`);
  }

  const contentType = response.headers.get("content-type") ?? "";
  if (!isDocxContentType(contentType)) {
    const text = sample(await response.text());
    throw new Error(
      `The server returned ${contentType || "an unknown content type"} instead of a Word document.${text ? ` Details: ${text}` : ""}`,
    );
  }

  return response.blob();
}
