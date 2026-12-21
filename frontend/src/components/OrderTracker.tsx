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
} from "lucide-react";
import type { Order } from "@/lib/types";

const STAGES = [
  { key: "PLACED", label: "Placed", icon: Receipt },
  { key: "ACCEPTED", label: "Accepted", icon: CheckCircle2 },
  { key: "PREPARING", label: "Preparing", icon: ChefHat },
  { key: "OUT_FOR_DELIVERY", label: "On the way", icon: Bike },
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
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
        <PackageCheck className="w-10 h-10 text-slate-300 mx-auto mb-3" />
        <h3 className="font-bold text-slate-800">No orders yet</h3>
        <p className="text-sm text-slate-500 mt-1">
          Order through Genie Chat or MCP and watch the live delivery simulator
          here.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {orders.map((order) => {
        const isCancelled = order.status === "CANCELLED";
        const isDelivered = order.status === "DELIVERED";
        const currentIdx = STAGES.findIndex((s) => s.key === order.status);
        const canCancel =
          order.status === "PLACED" || order.status === "ACCEPTED";

        return (
          <div
            key={order.order_id}
            className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900">
                    {order.restaurant_name}
                  </span>
                  <span className="font-mono text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {order.order_id}
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Delivering to: {order.delivery_address}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {!isCancelled && !isDelivered && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-orange-700 bg-orange-50 px-2.5 py-1 rounded-full">
                    <Clock className="w-3.5 h-3.5" /> ~
                    {order.remaining_eta_minutes} mins
                  </span>
                )}
                {!isCancelled && !isDelivered && (
                  <button
                    type="button"
                    onClick={() => onAdvance(order.order_id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 transition"
                    title="Advance simulator stage"
                  >
                    <FastForward className="w-3.5 h-3.5" /> Next Stage
                  </button>
                )}
                {canCancel && (
                  <button
                    type="button"
                    onClick={() => onCancel(order.order_id)}
                    className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-red-700 transition"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Cancel
                  </button>
                )}
              </div>
            </div>

            {/* Stage Progress Stepper */}
            {isCancelled ? (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-semibold flex items-center gap-2">
                <XCircle className="w-4 h-4" /> This order was cancelled.
              </div>
            ) : (
              <div className="grid grid-cols-5 gap-2">
                {STAGES.map((stage, idx) => {
                  const Icon = stage.icon;
                  const done = idx <= currentIdx;
                  const active = idx === currentIdx;
                  return (
                    <div
                      key={stage.key}
                      className={`p-2.5 rounded-xl border text-center transition ${
                        active
                          ? "bg-orange-50 border-orange-300 text-orange-700"
                          : done
                          ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                          : "bg-slate-50 border-slate-100 text-slate-400"
                      }`}
                    >
                      <Icon className="w-4 h-4 mx-auto mb-1" />
                      <div className="text-[11px] font-semibold">
                        {stage.label}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Items & Totals */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
              <div className="text-slate-600">
                {order.items
                  .map((i) => `${i.quantity}× ${i.dish_name}`)
                  .join(" · ")}
              </div>
              <div className="font-bold text-slate-900">
                Total: ₹{order.total}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
