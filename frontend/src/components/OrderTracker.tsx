"use client";

import { useState } from "react";
import {
  Check,
  Flame,
  Bike,
  PackageCheck,
  Receipt,
  XCircle,
  FastForward,
  MapPin,
  Lock,
} from "lucide-react";
import type { Order } from "@/lib/types";
import { formatInr } from "@/lib/foodImages";

const STAGES = [
  { key: "PLACED", label: "Placed", icon: Receipt },
  { key: "ACCEPTED", label: "Accepted", icon: Check },
  { key: "PREPARING", label: "Preparing", icon: Flame },
  { key: "OUT_FOR_DELIVERY", label: "On the Way", icon: Bike },
  { key: "DELIVERED", label: "Delivered", icon: PackageCheck },
] as const;

interface OrderTrackerProps {
  orders: Order[];
  onCancel: (orderId: string) => void;
  onAdvance: (orderId: string) => void;
  advanceAllowed?: boolean;
}

export function OrderTracker({
  orders,
  onCancel,
  onAdvance,
  advanceAllowed = true,
}: OrderTrackerProps) {
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});

  const toggleLog = (orderId: string) => {
    setExpandedLogs((prev) => ({ ...prev, [orderId]: !prev[orderId] }));
  };

  if (orders.length === 0) {
    return (
      <div className="max-w-3xl mx-auto bg-white rounded-2xl border border-[#E8E0D5] p-12 text-center shadow-card">
        <h2 className="font-display text-xl font-semibold text-[#1C1917]">
          No active orders
        </h2>
        <p className="text-sm text-[#57534E] mt-1">
          Place an order from Explore Kitchens or Genie Concierge to track live
          delivery stages.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold text-[#1C1917]">
          Live Orders
        </h1>
        <p className="text-xs text-[#57534E] mt-0.5">
          Real-time kitchen and delivery updates synced over SSE.
        </p>
      </div>

      {orders.map((ord) => {
        const isCancelled = ord.status === "CANCELLED";
        const isDelivered = ord.status === "DELIVERED";
        const canCancel = ord.status === "PLACED" || ord.status === "ACCEPTED";
        const curIdx = STAGES.findIndex((s) => s.key === ord.status);
        const logOpen = Boolean(expandedLogs[ord.order_id]);

        return (
          <article
            key={ord.order_id}
            className="bg-white rounded-2xl border border-[#E8E0D5] shadow-card p-5 sm:p-6 space-y-5"
          >
            {/* Header Row */}
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-display text-xl font-semibold text-[#1C1917]">
                    {ord.restaurant_name}
                  </h3>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-[#F4EFE6] border border-[#E8E0D5] text-[#1C1917] font-semibold">
                    {ord.order_id}
                  </span>
                  {!isCancelled && !isDelivered ? (
                    <span className="font-mono text-xs px-2 py-0.5 rounded bg-orange-50 text-[#C2410C] font-semibold tabular-nums">
                      ~{ord.remaining_eta_minutes} mins
                    </span>
                  ) : null}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-[#57534E] mt-1">
                  <MapPin className="w-3.5 h-3.5 text-[#C2410C] shrink-0" />
                  <span>{ord.delivery_address}</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isCancelled && !isDelivered ? (
                  canCancel ? (
                    <button
                      type="button"
                      onClick={() => onCancel(ord.order_id)}
                      className="px-3 py-1.5 rounded-lg bg-[#FEF2F2] hover:bg-red-100 border border-red-200 text-xs font-semibold text-[#DC2626] transition cursor-pointer"
                    >
                      Cancel Order
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4EFE6] border border-[#E8E0D5] text-xs font-semibold text-[#57534E]">
                      <Lock className="w-3.5 h-3.5" />
                      Preparing — cancellation closed
                    </span>
                  )
                ) : null}

                {!isCancelled && !isDelivered && advanceAllowed ? (
                  <button
                    type="button"
                    onClick={() => onAdvance(ord.order_id)}
                    className="px-3 py-1.5 rounded-lg bg-[#161412] hover:bg-stone-800 text-white text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                    title="Advance order simulator one stage"
                  >
                    <FastForward className="w-3.5 h-3.5" />
                    Next Stage
                  </button>
                ) : null}
              </div>
            </div>

            {/* 5-Stage Horizontal Stepper or Cancelled Banner */}
            {isCancelled ? (
              <div className="p-3.5 rounded-xl bg-[#FEF2F2] border border-red-200 text-red-900 text-sm flex items-center gap-2">
                <XCircle className="w-4 h-4 text-[#DC2626] shrink-0" />
                <span>
                  <strong>Order Cancelled</strong> — Full refund initiated.
                </span>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-1 pt-2">
                {STAGES.map((st, sIdx) => {
                  const Icon = st.icon;
                  const done = sIdx <= curIdx;
                  const cur = sIdx === curIdx;
                  return (
                    <div
                      key={st.key}
                      className="flex-1 flex flex-col items-center text-center"
                    >
                      <div
                        className={`w-8 h-8 rounded-full flex items-center justify-center border-2 transition ${
                          done
                            ? "bg-[#059669] border-[#059669] text-white"
                            : "bg-[#F4EFE6] border-[#E8E0D5] text-[#78716C]"
                        } ${cur && !isDelivered ? "ring-4 ring-emerald-100" : ""}`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                      </div>
                      <div
                        className={`text-[11px] font-semibold mt-1.5 ${
                          done ? "text-[#1C1917]" : "text-[#78716C]"
                        }`}
                      >
                        {st.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Items & Audit Log Toggle */}
            <div className="pt-3 border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="text-[#57534E]">
                {ord.items
                  .map(
                    (it) =>
                      `${it.quantity} × ${it.dish_name} (${formatInr(it.line_total)})`
                  )
                  .join(" · ")}{" "}
                ·{" "}
                <strong className="font-mono text-[#1C1917] tabular-nums">
                  {formatInr(ord.total)}
                </strong>
              </div>
              {ord.history && ord.history.length > 0 ? (
                <button
                  type="button"
                  onClick={() => toggleLog(ord.order_id)}
                  className="font-semibold text-[#C2410C] hover:underline cursor-pointer"
                >
                  {logOpen
                    ? "Hide Audit Log"
                    : `Audit Log (${ord.history.length})`}
                </button>
              ) : null}
            </div>

            {logOpen && ord.history && ord.history.length > 0 ? (
              <div className="pt-1">
                {ord.history.map((h, idx) => (
                  <div
                    key={`${h.status}-${idx}`}
                    className="flex items-start gap-3 py-2 border-t border-[#E8E0D5]/60 text-xs"
                  >
                    <span className="font-mono text-[#78716C] shrink-0 tabular-nums">
                      {new Date(h.timestamp).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </span>
                    <span className="font-mono font-semibold text-[#1C1917] shrink-0">
                      {h.status}
                    </span>
                    <span className="text-[#57534E]">{h.note}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </article>
        );
      })}
    </div>
  );
}
