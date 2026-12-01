/**
 * Safely read an API response. The old code called response.json() directly,
 * which turned any empty Vercel/serverless response into the opaque browser
 * error "Unexpected end of JSON input". This always produces an actionable
 * message instead.
 */
export async function readJsonResponse<T>(response: Response): Promise<T> {
  const text = await response.text();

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
    const sample = text.replace(/\s+/g, " ").trim().slice(0, 120);
    throw new Error(
      response.ok
        ? `The server returned an invalid response. ${sample ? `Details: ${sample}` : "Please retry."}`
        : `Request failed (${response.status}). ${sample ? `Details: ${sample}` : "Please retry."}`,
    );
  }

  if (!response.ok) {
    const error = (payload as { error?: { message?: string; code?: string } } | null)?.error;
    throw new Error(error?.message ?? `Request failed with status ${response.status}. Please try again.`);
  }

  return payload as T;
}

/** For binary endpoints such as DOCX export: parse error JSON, otherwise return the blob. */
export async function readBlobResponse(response: Response): Promise<Blob> {
  if (!response.ok) {
    await readJsonResponse<never>(response);
    throw new Error(`Export failed with status ${response.status}. Please try again.`);
  }
  return response.blob();
}
