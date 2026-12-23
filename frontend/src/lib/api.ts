import type { Cart, ToolCallTrace } from "./types";

// Uses same-origin proxy ("") by default so ONE deployed URL serves UI, /api/*, and /mcp.
// Set NEXT_PUBLIC_API_URL to talk directly to a separate backend origin if desired.
export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "";

export async function apiFetch<T>(
  path: string,
  options: {
    method?: string;
    token?: string | null;
    body?: unknown;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (options.token) {
    headers["Authorization"] = `Bearer ${options.token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    method: options.method || "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.detail;
    const msg =
      typeof detail === "string"
        ? detail
        : detail?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data as T;
}

export interface StreamHandlers {
  onToken: (chunk: string) => void;
  onToolCall: (tc: ToolCallTrace) => void;
  onToolResult: (tc: ToolCallTrace) => void;
  onCart: (cart: Cart) => void;
  onOrderStatus: (payload: Record<string, unknown>) => void;
  onDone: (payload: Record<string, unknown>) => void;
  onError: (msg: string) => void;
}

export async function streamGenieChat(
  token: string,
  message: string,
  handlers: StreamHandlers
): Promise<void> {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      Accept: "text/event-stream",
    },
    body: JSON.stringify({ message, persist_history: true }),
  });

  if (!res.ok || !res.body) {
    const errText = await res.text().catch(() => "Chat request failed");
    handlers.onError(errText);
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let currentEvent = "message";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() || "";

    for (const block of parts) {
      const lines = block.split(/\r?\n/);
      let evName = currentEvent;
      const dataLines: string[] = [];
      for (const line of lines) {
        if (line.startsWith("event:")) {
          evName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trim());
        }
      }
      if (!dataLines.length) continue;
      const rawData = dataLines.join("\n");
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawData);
      } catch {
        continue;
      }

      if (evName === "token" && typeof parsed.text === "string") {
        handlers.onToken(parsed.text);
      } else if (evName === "tool_call") {
        handlers.onToolCall({
          id: String(parsed.id || ""),
          name: String(parsed.name || ""),
          args: (parsed.args as Record<string, unknown>) || {},
          pending: true,
        });
      } else if (evName === "tool_result") {
        handlers.onToolResult({
          id: String(parsed.id || ""),
          name: String(parsed.name || ""),
          args: (parsed.args as Record<string, unknown>) || {},
          result: (parsed.result as Record<string, unknown>) || {},
          latency_ms: Number(parsed.latency_ms || 0),
          is_error: Boolean(parsed.is_error),
          pending: false,
        });
      } else if (evName === "cart") {
        handlers.onCart(parsed as unknown as Cart);
      } else if (evName === "order_status") {
        handlers.onOrderStatus(parsed);
      } else if (evName === "done") {
        handlers.onDone(parsed);
      } else if (evName === "error") {
        handlers.onError(String(parsed.message || "Agent error"));
      }
      currentEvent = "message";
    }
  }
}

/**
 * Authenticated SSE subscriber using Authorization: Bearer header instead of
 * EventSource query-string tokens (prevents token leakage in proxy/browser logs).
 */
export function subscribeOrderStream(
  token: string,
  onOrderStatus: (data: {
    order_id: string;
    restaurant_name: string;
    status: string;
    note: string;
    remaining_eta_minutes: number;
    timestamp: string;
  }) => void
): () => void {
  const controller = new AbortController();

  (async () => {
    while (!controller.signal.aborted) {
      try {
        const res = await fetch(`${API_BASE}/api/orders/stream`, {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: "text/event-stream",
          },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) break;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (!controller.signal.aborted) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split(/\r?\n\r?\n/);
          buffer = blocks.pop() || "";

          for (const block of blocks) {
            let evName = "message";
            const dataLines: string[] = [];
            for (const line of block.split(/\r?\n/)) {
              if (line.startsWith("event:")) evName = line.slice(6).trim();
              else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
            }
            if (evName === "order_status" && dataLines.length > 0) {
              try {
                onOrderStatus(JSON.parse(dataLines.join("\n")));
              } catch {
                // ignore malformed SSE JSON
              }
            }
          }
        }
      } catch {
        if (controller.signal.aborted) break;
      }
      // Brief pause before reconnect
      await new Promise((r) => setTimeout(r, 3000));
    }
  })();

  return () => controller.abort();
}
