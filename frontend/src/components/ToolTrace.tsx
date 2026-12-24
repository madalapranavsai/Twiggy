"use client";

import { memo, useState } from "react";
import {
  ChevronDown,
  ChevronUp,
  Terminal,
  ShieldAlert,
  Loader2,
} from "lucide-react";
import type { ToolCallTrace } from "@/lib/types";

export const ToolTrace = memo(function ToolTrace({
  calls,
}: {
  calls: ToolCallTrace[];
}) {
  const hasError = calls.some((c) => c.is_error);
  const [open, setOpen] = useState(hasError);

  if (!calls || calls.length === 0) return null;

  const isPending = calls.some((c) => c.pending);
  const totalMs = calls.reduce((acc, c) => acc + (c.latency_ms || 0), 0);
  const chain = calls.map((c) => c.name).join(" → ");

  return (
    <div
      className={`mb-2 rounded-xl border overflow-hidden ${
        hasError
          ? "border-red-200 bg-[#FEF2F2] text-red-900"
          : "border-[#E8E0D5] bg-[#F4EFE6]/90 text-[#1C1917]"
      }`}
    >
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left text-xs cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isPending ? (
            <Loader2 className="w-3.5 h-3.5 shrink-0 text-[#EA580C] animate-spin" />
          ) : hasError ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-[#DC2626]" />
          ) : (
            <Terminal className="w-3.5 h-3.5 shrink-0 text-[#059669]" />
          )}
          <span className="font-mono font-medium truncate">{chain}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isPending && totalMs > 0 ? (
            <span className="font-mono text-[11px] text-[#57534E] tabular-nums">
              {totalMs}ms
            </span>
          ) : null}
          {open ? (
            <ChevronUp className="w-3.5 h-3.5 text-[#57534E]" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5 text-[#57534E]" />
          )}
        </div>
      </button>

      {open ? (
        <div className="bg-[#161412] text-stone-200">
          {calls.map((c) => {
            const bad = Boolean(c.is_error);
            const guardrailCode =
              bad && typeof c.result?.code === "string"
                ? c.result.code
                : bad && typeof c.result?.error === "string"
                ? c.result.error
                : null;

            return (
              <div
                key={c.id}
                className="p-3.5 border-t border-stone-800 first:border-t-0"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        c.pending
                          ? "bg-[#FC8019] animate-pulse"
                          : bad
                          ? "bg-red-500"
                          : "bg-emerald-400"
                      }`}
                    />
                    <span className="font-mono text-xs font-semibold text-orange-300">
                      {c.name}
                    </span>
                    {guardrailCode ? (
                      <span className="px-1.5 py-0.5 rounded bg-red-950 border border-red-800 text-red-300 font-mono text-[10px] font-semibold">
                        GUARDRAIL: {guardrailCode}
                      </span>
                    ) : null}
                  </div>
                  {c.latency_ms !== undefined && !c.pending ? (
                    <span className="font-mono text-[11px] text-stone-400 tabular-nums">
                      {c.latency_ms}ms
                    </span>
                  ) : null}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="rounded-lg bg-stone-950 border border-stone-800 p-2.5 overflow-x-auto max-h-40">
                    <div className="text-[10px] uppercase text-stone-500 mb-1">
                      Arguments
                    </div>
                    <pre className="text-stone-300 whitespace-pre-wrap break-all">
                      {JSON.stringify(c.args, null, 2)}
                    </pre>
                  </div>
                  {c.result ? (
                    <div className="rounded-lg bg-stone-950 border border-stone-800 p-2.5 overflow-x-auto max-h-40">
                      <div className="text-[10px] uppercase text-stone-500 mb-1">
                        Result
                      </div>
                      <pre
                        className={`whitespace-pre-wrap break-all ${
                          bad ? "text-red-300" : "text-emerald-300"
                        }`}
                      >
                        {JSON.stringify(c.result, null, 2).slice(0, 1400)}
                      </pre>
                    </div>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
});
