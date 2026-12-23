"use client";

import {
  CheckCircle2,
  ChefHat,
  Bike,
  PackageCheck,
  Receipt,
  XCircle,
  FastForward,
  Clock,
  MapPin,
  Lock,
} from "lucide-react";
import type { Order } from "@/lib/types";

const STAGES = [
  { key: "PLACED", label: "Placed", icon: Receipt },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { key: "PREPARING", label: "Preparing", icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the Way", icon: Bike },
  { key: "DELIVERED", label: "Delivered", icon: PackageCheck },
] as const;

interface OrderTrackerProps {
  orders: Order[];
  onCancel: (orderId: string) => void;
  onAdvance: (orderId: string) => void;
}

export function OrderTracker({
  orders,
  onCancel,
  onAdvance,
}: OrderTrackerProps) {
  if (orders.length === 0) {
    return (
      <div className="surface-card rounded-3xl p-14 text-center max-w-xl mx-auto">
        <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] flex items-center justify-center text-[#D6CCC0]">
          <PackageCheck className="w-8 h-8" />
        </div>
        <h3 className="font-display text-xl font-semibold text-[#1C1917]">
          No live orders yet
        </h3>
        <p className="text-sm text-[#57534E] mt-1.5 max-w-sm mx-auto">
          Place an order via Genie Chat or an external MCP client to watch the
          live delivery simulator stream transitions in real time.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-5 max-w-4xl mx-auto">
      {orders.map((order) => {
        const isCancelled = order.status === "CANCELLED";
        const isDelivered = order.status === "DELIVERED";
        const currentIdx = STAGES.findIndex((s) => s.key === order.status);
        const canCancel =
          order.status === "PLACED" || order.status === "ACCEPTED";
        const progressPct =
          currentIdx <= 0 ? 0 : Math.round((currentIdx / (STAGES.length - 1)) * 100);

        return (
          <div
            key={order.order_id}
            className="surface-card rounded-3xl p-6 space-y-5"
          >
            {/* Header */}
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h3 className="font-display text-xl font-semibold text-[#1C1917]">
                    {order.restaurant_name}
                  </h3>
                  <span className="font-mono text-xs px-2.5 py-0.5 rounded-full bg-[#F4EFE6] border border-[#E8E0D5] text-[#57534E]">
                    {order.order_id}
                  </span>
                </div>
                <p className="text-xs text-[#57534E] mt-1 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#EA580C] shrink-0" />
                  {order.delivery_address}
                </p>
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {!isCancelled && !isDelivered ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#C2410C] bg-orange-50 border border-orange-200 px-3 py-1.5 rounded-full font-mono">
                    <Clock className="w-3.5 h-3.5" />~
                    {order.remaining_eta_minutes} mins
                  </span>
                ) : null}

                {!isCancelled && !isDelivered ? (
                  <button
                    type="button"
                    onClick={() => onAdvance(order.order_id)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-[#FAF7F2] hover:bg-[#F4EFE6] border border-[#E8E0D5] text-[#1C1917] transition cursor-pointer"
                    title="Advance simulator one stage immediately"
                  >
                    <FastForward className="w-3.5 h-3.5 text-[#EA580C]" /> Next
                    Stage
                  </button>
                ) : null}

                {canCancel ? (
                  <button
                    type="button"
                    onClick={() => onCancel(order.order_id)}
                    className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 transition cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
                ) : !isCancelled && !isDelivered ? (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-1.5 rounded-xl bg-stone-100 text-stone-500"
                    title="Cancellation is only allowed in PLACED or ACCEPTED stages"
                  >
                    <Lock className="w-3 h-3" /> Preparing
                  </span>
                ) : null}
              </div>
            </div>

            {/* Stage Progress Stepper */}
            {isCancelled ? (
              <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs font-semibold flex items-center gap-2">
                <XCircle className="w-4 h-4 shrink-0" />
                This order was cancelled before kitchen preparation began.
              </div>
            ) : (
              <div className="relative pt-2 pb-1">
                {/* Connecting track */}
                <div className="hidden sm:block absolute top-6 left-10 right-10 h-1 bg-[#F4EFE6] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-500 to-[#FC8019] transition-all duration-700"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 relative z-10">
                  {STAGES.map((stage, idx) => {
                    const Icon = stage.icon;
                    const done = idx < currentIdx || isDelivered;
                    const active = idx === currentIdx && !isDelivered;
                    return (
                      <div
                        key={stage.key}
                        className={`p-3 rounded-2xl border text-center transition ${
                          active
                            ? "bg-orange-50 border-[#EA580C] text-[#C2410C] shadow-xs"
                            : done
                            ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
                            : "bg-[#FAF7F2] border-[#E8E0D5] text-[#A8A29E]"
                        }`}
                      >
                        <div
                          className={`w-8 h-8 mx-auto mb-1.5 rounded-xl flex items-center justify-center ${
                            active
                              ? "bg-[#EA580C] text-white animate-pulse-ring"
                              : done
                              ? "bg-emerald-600 text-white"
                              : "bg-white border border-[#E8E0D5] text-[#A8A29E]"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="text-[11px] font-bold">
                          {stage.label}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Items & Totals */}
            <div className="p-4 rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="text-[#44403C] font-medium">
                {order.items
                  .map((i) => `${i.quantity}× ${i.dish_name}`)
                  .join("  ·  ")}
              </div>
              <div className="font-mono font-extrabold text-sm text-[#1C1917]">
                Total ₹{order.total}
              </div>
            </div>

            {/* Event Audit Log */}
            {order.history && order.history.length > 0 ? (
              <div className="pt-2 border-t border-[#F4EFE6]">
                <div className="text-[10px] uppercase tracking-wider font-bold text-[#78716C] mb-2">
                  Live Simulator Timeline
                </div>
                <div className="space-y-1.5">
                  {order.history.map((ev, idx) => (
                    <div
                      key={`${ev.status}-${idx}`}
                      className="flex items-center justify-between gap-3 text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-1.5 h-1.5 rounded-full bg-[#EA580C] shrink-0" />
                        <span className="font-mono text-[11px] font-semibold text-[#1C1917]">
                          {ev.status}
                        </span>
                        <span className="text-[#57534E] truncate">
                          — {ev.note}
                        </span>
                      </div>
                      <span className="font-mono text-[10px] text-[#78716C] shrink-0">
                        {new Date(ev.timestamp).toLocaleTimeString([], {
                          hour: "2-digit",
                          minute: "2-digit",
                          second: "2-digit",
                        })}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
