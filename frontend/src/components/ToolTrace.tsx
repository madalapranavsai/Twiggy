"use client";

import { memo, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Terminal,
  ShieldAlert,
  CheckCircle2,
  Loader2,
  ArrowRight,
  Clock,
} from "lucide-react";
import type { ToolCallTrace } from "@/lib/types";

export const ToolTrace = memo(function ToolTrace({
  calls,
}: {
  calls: ToolCallTrace[];
}) {
  const [open, setOpen] = useState(false);

  if (!calls || calls.length === 0) return null;

  const hasError = calls.some((c) => c.is_error);
  const isPending = calls.some((c) => c.pending);
  const totalMs = calls.reduce((acc, c) => acc + (c.latency_ms || 0), 0);

  return (
    <div className="mb-2.5 rounded-2xl border border-[#E8E0D5] bg-[#FAF7F2] overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 hover:bg-[#F4EFE6]/80 transition text-left cursor-pointer"
      >
        <div className="flex items-center gap-2 min-w-0 flex-1">
          {isPending ? (
            <Loader2 className="w-3.5 h-3.5 text-[#EA580C] animate-spin shrink-0" />
          ) : hasError ? (
            <ShieldAlert className="w-3.5 h-3.5 text-red-600 shrink-0" />
          ) : (
            <Terminal className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          )}

          <span className="font-bold text-[#1C1917] shrink-0">
            MCP Pipeline
          </span>

          {/* Step chain */}
          <div className="hidden sm:flex items-center gap-1 overflow-x-auto no-scrollbar">
            {calls.map((c, idx) => (
              <div key={c.id} className="flex items-center gap-1 shrink-0">
                {idx > 0 ? (
                  <ArrowRight className="w-2.5 h-2.5 text-[#A8A29E]" />
                ) : null}
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-medium border ${
                    c.pending
                      ? "bg-orange-50 border-orange-200 text-[#C2410C]"
                      : c.is_error
                      ? "bg-red-50 border-red-200 text-red-700"
                      : "bg-white border-[#E8E0D5] text-[#44403C]"
                  }`}
                >
                  {c.name}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isPending && totalMs > 0 ? (
            <span className="inline-flex items-center gap-1 font-mono text-[10px] text-[#78716C] bg-white px-2 py-0.5 rounded-full border border-[#E8E0D5]">
              <Clock className="w-2.5 h-2.5" />
              {totalMs}ms
            </span>
          ) : null}
          {open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[#78716C]" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[#78716C]" />
          )}
        </div>
      </button>

      {open ? (
        <div className="divide-y divide-white/10 border-t border-[#E8E0D5] bg-[#161412] text-stone-200">
          {calls.map((c) => (
            <div key={c.id} className="p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 flex-wrap">
                  {c.pending ? (
                    <Loader2 className="w-3.5 h-3.5 text-[#FC8019] animate-spin" />
                  ) : c.is_error ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-red-400" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  <span className="font-mono font-semibold text-white">
                    {c.name}
                  </span>
                  {c.is_error && typeof c.result?.code === "string" ? (
                    <span className="px-2 py-0.5 rounded-full bg-red-500/20 border border-red-500/30 text-red-300 font-mono text-[10px] font-semibold">
                      GUARDRAIL: {c.result.code}
                    </span>
                  ) : null}
                </div>
                {c.latency_ms !== undefined && !c.pending ? (
                  <span className="text-[10px] text-stone-400 font-mono">
                    {c.latency_ms}ms
                  </span>
                ) : null}
              </div>

              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold mb-1">
                    Arguments
                  </div>
                  <pre className="p-2.5 rounded-xl bg-black/50 border border-white/10 text-[11px] font-mono text-amber-200/90 overflow-x-auto max-h-32">
                    {JSON.stringify(c.args, null, 2)}
                  </pre>
                </div>
                {c.result ? (
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-stone-500 font-semibold mb-1">
                      MCP Response
                    </div>
                    <pre className="p-2.5 rounded-xl bg-black/50 border border-white/10 text-[11px] font-mono text-emerald-200/90 overflow-x-auto max-h-32">
                      {JSON.stringify(c.result, null, 2).slice(0, 1200)}
                    </pre>
                  </div>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
});
