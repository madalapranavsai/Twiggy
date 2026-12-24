import { NextRequest } from "next/server";

const STRIPPED_REQUEST_HEADERS = new Set([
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
  // Strip client-spoofable forwarding headers so attackers cannot bypass backend rate limits
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "forwarded",
]);

const STRIPPED_RESPONSE_HEADERS = new Set([
  "connection",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "content-length",
  "content-encoding",
]);

export function getBackendOrigin(): string {
  const raw =
    process.env.BACKEND_URL ||
    process.env.NEXT_PUBLIC_API_URL ||
    "http://127.0.0.1:8000";
  return raw.replace(/\/$/, "");
}

const MAX_PROXY_BODY_BYTES = 1_048_576; // 1 MB

async function readBoundedBody(
  req: NextRequest,
  maxBytes: number
): Promise<Uint8Array | "TOO_LARGE"> {
  if (!req.body) return new Uint8Array(0);
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel().catch(() => {});
          return "TOO_LARGE";
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }
  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return combined;
}

export async function proxyToBackend(
  req: NextRequest,
  targetPath: string,
  requiredPrefix?: string
): Promise<Response> {
  const origin = getBackendOrigin();
  const search = req.nextUrl.search || "";

  let baseParsed: URL;
  let targetUrl: URL;
  try {
    baseParsed = new URL(origin);
    targetUrl = new URL(`${targetPath}${search}`, baseParsed);
  } catch {
    return new Response(
      JSON.stringify({ error: "bad_request", message: "Invalid request target." }),
      { status: 400, headers: { "content-type": "application/json" } }
    );
  }
  if (
    targetUrl.origin !== baseParsed.origin ||
    (requiredPrefix && !targetUrl.pathname.startsWith(requiredPrefix))
  ) {
    return new Response(
      JSON.stringify({ error: "bad_request", message: "Invalid API path." }),
      { status: 400, headers: { "content-type": "application/json" } }
    );
  }

  const contentLengthHeader = req.headers.get("content-length");
  if (contentLengthHeader !== null) {
    if (!/^\d+$/.test(contentLengthHeader.trim())) {
      return new Response(
        JSON.stringify({ error: "bad_request", message: "Invalid Content-Length header." }),
        { status: 400, headers: { "content-type": "application/json" } }
      );
    }
    const declaredLen = Number(contentLengthHeader.trim());
    if (!Number.isSafeInteger(declaredLen) || declaredLen > MAX_PROXY_BODY_BYTES) {
      return new Response(
        JSON.stringify({ error: "payload_too_large", message: "Request body exceeds 1 MB limit." }),
        { status: 413, headers: { "content-type": "application/json" } }
      );
    }
  }

  const headers = new Headers();
  req.headers.forEach((value, key) => {
    if (!STRIPPED_REQUEST_HEADERS.has(key.toLowerCase())) {
      headers.set(key, value);
    }
  });

  const method = req.method.toUpperCase();
  const hasBody = method !== "GET" && method !== "HEAD";
  let body: BodyInit | undefined;
  if (hasBody) {
    const readResult = await readBoundedBody(req, MAX_PROXY_BODY_BYTES);
    if (readResult === "TOO_LARGE") {
      return new Response(
        JSON.stringify({ error: "payload_too_large", message: "Request body exceeds 1 MB limit." }),
        { status: 413, headers: { "content-type": "application/json" } }
      );
    }
    if (readResult.byteLength > 0) {
      body = readResult as unknown as BodyInit;
    }
  }

  let upstream: Response;
  try {
    upstream = await fetch(targetUrl.toString(), {
      method,
      headers,
      body,
      redirect: "manual",
      cache: "no-store",
    });
  } catch (err) {
    console.error("[proxyToBackend] Upstream request failed:", err);
    return new Response(
      JSON.stringify({
        error: "backend_unreachable",
        message: "Backend service is temporarily unavailable. Please try again shortly.",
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
    if (!STRIPPED_RESPONSE_HEADERS.has(lower)) {
      resHeaders.set(key, value);
    }
  });

  const contentType = resHeaders.get("content-type") || "";
  if (contentType.includes("text/event-stream")) {
    resHeaders.set("cache-control", "no-cache, no-transform");
    resHeaders.set("x-accel-buffering", "no");
  } else if (!resHeaders.has("cache-control")) {
    resHeaders.set("cache-control", "no-store");
  }

  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: resHeaders,
  });
}
