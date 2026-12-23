import { NextRequest } from "next/server";

const HOP_BY_HOP_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "host",
  "content-length",
]);

export function getBackendOrigin(): string {
  const raw =
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:8000";
  return raw.replace(/\/$/, "");
}

const MAX_PROXY_BODY_BYTES = 1_048_576; // 1 MB

export async function proxyToBackend(
  req: NextRequest,
  targetPath: string
): Promise<Response> {
  const origin = getBackendOrigin();
  const search = req.nextUrl.search || "";
  const url = `${origin}${targetPath}${search}`;

  const rawLen = Number(req.headers.get("content-length") || 0);
  if (rawLen > MAX_PROXY_BODY_BYTES) {
    return new Response(
      JSON.stringify({ error: "payload_too_large", message: "Request body exceeds 1 MB limit." }),
      { status: 413, headers: { "content-type": "application/json" } }
    );
  }

  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!HOP_BY_HOP_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  const method = req.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  const body = hasBody ? await req.arrayBuffer() : undefined;
  if (body && body.byteLength > MAX_PROXY_BODY_BYTES) {
    return new Response(
      JSON.stringify({ error: "payload_too_large", message: "Request body exceeds 1 MB limit." }),
      { status: 413, headers: { "content-type": "application/json" } }
    );
  }

  let upstream: Response;
  try {
    upstream = await fetch(url, {
      method,
      headers,
      body: body && body.byteLength > 0 ? body : undefined,
      redirect: "manual",
      cache: "no-store",
    });
  } catch (err) {
    return new Response(
      JSON.stringify({
        error: "backend_unreachable",
        message:
          err instanceof Error
            ? `Could not reach Twiggy backend at ${origin}: ${err.message}`
            : "Could not reach Twiggy backend",
      }),
      {
        status: 502,
        headers: { "content-type": "application/json" },
      }
    );
  }

  const resHeaders = new Headers();
  upstream.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      !HOP_BY_HOP_HEADERS.has(lower) &&
      lower !== "content-encoding"
    ) {
      resHeaders.set(key, value);
    }
  });

  const contentType = resHeaders.get("content-type") || "";
  if (contentType.includes("text/event-stream")) {
    resHeaders.set("cache-control", "no-cache, no-transform");
    resHeaders.set("x-accel-buffering", "no");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  });
}
