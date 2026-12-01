import { NextResponse } from "next/server";
import { AnalysisRequestError } from "@/lib/parsing/validateFile";

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export function jsonOk<T>(data: T, status = 200): NextResponse<T> {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function jsonError(code: string, message: string, status: number): NextResponse<ApiErrorBody> {
  return NextResponse.json({ error: { code, message } }, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

export function methodNotAllowed(): NextResponse<ApiErrorBody> {
  return jsonError("METHOD_NOT_ALLOWED", "This endpoint only accepts POST requests.", 405);
}

export function toApiError(error: unknown, fallbackMessage: string): NextResponse<ApiErrorBody> {
  if (error instanceof AnalysisRequestError) {
    return jsonError(error.code, error.message, error.status);
  }
  console.error("ATS API request failed:", error);
  return jsonError("INTERNAL_ERROR", fallbackMessage, 500);
}

/** Guarantees a JSON response even when a handler throws before its own catch runs. */
export async function withApiErrors(
  run: () => Promise<Response> | Response,
  fallbackMessage: string,
): Promise<Response> {
  try {
    return await run();
  } catch (error) {
    return toApiError(error, fallbackMessage);
  }
}

/** Parse a JSON body with a friendly 400 instead of an opaque SyntaxError. */
export async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await request.json();
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Expected a JSON object.");
    }
    return body as Record<string, unknown>;
  } catch {
    throw new AnalysisRequestError("INVALID_JSON", "The request body must be valid JSON.", 400);
  }
}
