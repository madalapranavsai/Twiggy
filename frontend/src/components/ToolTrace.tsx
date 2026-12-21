"use client";

import { useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Cpu,
  ShieldAlert,
  CheckCircle2,
  Loader2,
} from "lucide-react";
import type { ToolCallTrace } from "@/lib/types";

export function ToolTrace({ calls }: { calls: ToolCallTrace[] }) {
  const [open, setOpen] = useState(false);

  if (!calls || calls.length === 0) return null;

  const hasError = calls.some((c) => c.is_error);
  const isPending = calls.some((c) => c.pending);

  return (
    <div className="mb-2.5 rounded-xl border border-slate-200 bg-slate-50/80 overflow-hidden text-xs">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-100/80 transition text-left"
      >
        <div className="flex items-center gap-2 min-w-0">
          {isPending ? (
            <Loader2 className="w-3.5 h-3.5 text-orange-500 animate-spin shrink-0" />
          ) : hasError ? (
            <ShieldAlert className="w-3.5 h-3.5 text-red-500 shrink-0" />
          ) : (
            <Cpu className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
          )}
          <span className="font-semibold text-slate-700 truncate">
            MCP Trace ({calls.length} {calls.length === 1 ? "tool" : "tools"})
          </span>
          <div className="hidden sm:flex items-center gap-1 overflow-hidden">
            {calls.map((c) => (
              <span
                key={c.id}
                className={`px-1.5 py-0.5 rounded font-mono text-[10px] ${
                  c.pending
                    ? "bg-orange-100 text-orange-700"
                    : c.is_error
                    ? "bg-red-100 text-red-700"
                    : "bg-white border border-slate-200 text-slate-600"
                }`}
              >
                {c.name}
              </span>
            ))}
          </div>
        </div>
        {open ? (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        ) : (
          <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
        )}
      </button>

      {open && (
        <div className="divide-y divide-slate-200 border-t border-slate-200 bg-white">
          {calls.map((c) => (
            <div key={c.id} className="p-2.5 space-y-1.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  {c.pending ? (
                    <Loader2 className="w-3 h-3 text-orange-500 animate-spin" />
                  ) : c.is_error ? (
                    <ShieldAlert className="w-3 h-3 text-red-500" />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                  )}
                  <span className="font-mono font-bold text-slate-800">
                    {c.name}
                  </span>
                  {c.is_error && typeof c.result?.code === "string" && (
                    <span className="px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-mono text-[10px] font-semibold">
                      {c.result.code}
                    </span>
                  )}
                </div>
                {c.latency_ms !== undefined && !c.pending && (
                  <span className="text-[10px] text-slate-400 font-mono">
                    {c.latency_ms}ms
                  </span>
                )}
              </div>

              <div className="grid sm:grid-cols-2 gap-2">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-0.5">
                    Input Args
                  </div>
                  <pre className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] font-mono text-slate-700 overflow-x-auto max-h-28">
                    {JSON.stringify(c.args, null, 2)}
                  </pre>
                </div>
                {c.result && (
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-0.5">
                      MCP Output
                    </div>
                    <pre className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] font-mono text-slate-700 overflow-x-auto max-h-28">
                      {JSON.stringify(c.result, null, 2).slice(0, 1200)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
