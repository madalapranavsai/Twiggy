import { NextRequest } from "next/server";
import { proxyToBackend } from "@/lib/proxy";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handle(
  req: NextRequest,
  context: { params: Promise<{ path: string[] }> }
) {
  const { path } = await context.params;
  if (!Array.isArray(path) || path.length === 0) {
    return new Response(
      JSON.stringify({ error: "bad_request", message: "Invalid API path." }),
      { status: 400, headers: { "content-type": "application/json" } }
    );
  }
  for (const seg of path) {
    if (
      !seg ||
      seg === "." ||
      seg === ".." ||
      /[/\\?#\x00-\x1f\x7f]/.test(seg)
    ) {
      return new Response(
        JSON.stringify({ error: "bad_request", message: "Invalid API path segment." }),
        { status: 400, headers: { "content-type": "application/json" } }
      );
    }
  }
  const targetPath = `/api/${path.map(encodeURIComponent).join("/")}`;
  return proxyToBackend(req, targetPath, "/api/");
}

export const GET = handle;
export const POST = handle;
export const PUT = handle;
export const PATCH = handle;
export const DELETE = handle;
export const OPTIONS = handle;
