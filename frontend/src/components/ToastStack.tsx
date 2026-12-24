"use client";

import { memo } from "react";

export type ToastTone = "default" | "ok" | "err" | "warn";

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

const TONE_CLASSES: Record<ToastTone, string> = {
  default: "bg-[#161412] text-white border-stone-800",
  ok: "bg-emerald-950 text-emerald-50 border-emerald-800",
  err: "bg-red-800 text-white border-red-900",
  warn: "bg-amber-800 text-white border-amber-900",
};

export const ToastStack = memo(function ToastStack({
  toasts,
  onDismiss,
}: {
  toasts: ToastItem[];
  onDismiss?: (id: string) => void;
}) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-[90] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          onClick={() => onDismiss?.(t.id)}
          className={`pointer-events-auto px-4 py-3 rounded-xl border shadow-elevated text-sm font-medium transition-all cursor-pointer ${TONE_CLASSES[t.tone]}`}
        >
          {t.message}
        </div>
      ))}
    </div>
  );
});
