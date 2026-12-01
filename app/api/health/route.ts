import { jsonOk, methodNotAllowed } from "@/lib/api/response";

export const runtime = "nodejs";

export function GET() {
  return jsonOk({ status: "ok", engine: "hybrid-local", requiresApiKey: false });
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
