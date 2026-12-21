"use client";

import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  AlertTriangle,
  Clock,
  CheckCircle2,
  Sparkles,
} from "lucide-react";
import type { Cart, Order } from "@/lib/types";

interface CartPanelProps {
  cart: Cart;
  activeOrder: Order | null;
  onUpdateQty: (dishId: string, newQty: number) => void;
  onClearCart: () => void;
  onAskPreview: () => void;
  onOpenOrders: () => void;
}

export function CartPanel({
  cart,
  activeOrder,
  onUpdateQty,
  onClearCart,
  onAskPreview,
  onOpenOrders,
}: CartPanelProps) {
  return (
    <div className="flex flex-col gap-4 h-full">
      {/* Live Cart Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50/70">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-4 h-4 text-[#fc8019]" />
            <h2 className="font-bold text-sm text-slate-900">Live Cart</h2>
            {cart.item_count > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-orange-100 text-orange-700 text-xs font-bold">
                {cart.item_count}
              </span>
            )}
          </div>
          {cart.items.length > 0 && (
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs text-slate-400 hover:text-red-500 flex items-center gap-1 transition"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </button>
          )}
        </div>

        <div className="p-4 flex-1 overflow-y-auto max-h-[420px]">
          {cart.items.length === 0 ? (
            <div className="py-10 text-center">
              <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-orange-50 flex items-center justify-center text-orange-400">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="text-sm font-semibold text-slate-700">
                Your cart is empty
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Ask Genie for a craving — cart updates appear here live as MCP
                tools run.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {cart.restaurant_name && (
                <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      {cart.restaurant_name}
                    </div>
                    {cart.eta_minutes && (
                      <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 text-orange-500" />
                        Est. delivery ~{cart.eta_minutes} mins
                      </div>
                    )}
                  </div>
                  <span
                    className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                      cart.restaurant_is_open === false
                        ? "bg-red-100 text-red-700"
                        : "bg-emerald-100 text-emerald-700"
                    }`}
                  >
                    {cart.restaurant_is_open === false ? "Closed" : "Open"}
                  </span>
                </div>
              )}

              <div className="space-y-2.5">
                {cart.items.map((item) => (
                  <div
                    key={item.dish_id}
                    className="flex items-start justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`w-2.5 h-2.5 rounded-sm border shrink-0 flex items-center justify-center ${
                            item.veg_type === "veg"
                              ? "border-emerald-600"
                              : item.veg_type === "egg"
                              ? "border-amber-500"
                              : "border-red-600"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              item.veg_type === "veg"
                                ? "bg-emerald-600"
                                : item.veg_type === "egg"
                                ? "bg-amber-500"
                                : "bg-red-600"
                            }`}
                          />
                        </span>
                        <span className="font-semibold text-slate-800 truncate">
                          {item.dish_name}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        ₹{item.unit_price} each
                        {item.jain_friendly ? " · Jain" : ""}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <div className="inline-flex items-center border border-slate-200 rounded-lg bg-slate-50">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(item.dish_id, item.quantity - 1)
                          }
                          className="p-1 hover:bg-slate-200/70 rounded-l-lg text-slate-600"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 font-bold text-slate-800">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(item.dish_id, item.quantity + 1)
                          }
                          className="p-1 hover:bg-slate-200/70 rounded-r-lg text-slate-600"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="font-bold text-slate-800 w-12 text-right">
                        ₹{item.line_total}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {cart.warnings.length > 0 && (
                <div className="space-y-1.5 pt-2">
                  {cart.warnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 text-[11px] flex items-start gap-2"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-3 border-t border-slate-100 space-y-1 text-xs">
                <div className="flex justify-between text-slate-500">
                  <span>Subtotal</span>
                  <span>₹{cart.subtotal}</span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>Delivery fee</span>
                  <span>
                    {cart.delivery_fee === 0 ? "FREE" : `₹${cart.delivery_fee}`}
                  </span>
                </div>
                <div className="flex justify-between text-slate-500">
                  <span>GST (5%)</span>
                  <span>₹{cart.tax}</span>
                </div>
                <div className="flex justify-between font-extrabold text-sm text-slate-900 pt-1.5 border-t border-slate-100">
                  <span>Total</span>
                  <span>₹{cart.total}</span>
                </div>
              </div>

              <button
                type="button"
                onClick={onAskPreview}
                className="w-full py-2.5 rounded-xl bg-[#fc8019] hover:bg-orange-600 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-sm transition"
              >
                <Sparkles className="w-3.5 h-3.5" /> Preview Order with Genie
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Live Active Order Widget */}
      {activeOrder && (
        <div className="bg-white rounded-2xl border border-emerald-200 shadow-sm p-4">
          <div className="flex items-center justify-between mb-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700">
              <CheckCircle2 className="w-3.5 h-3.5" /> Live Order
            </span>
            <span className="font-mono text-[11px] text-slate-500">
              {activeOrder.order_id}
            </span>
          </div>
          <div className="text-xs font-semibold text-slate-800">
            {activeOrder.restaurant_name} · ₹{activeOrder.total}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-orange-100 text-orange-700">
              {activeOrder.status.replaceAll("_", " ")}
            </span>
            {activeOrder.remaining_eta_minutes > 0 && (
              <span className="text-[11px] text-slate-500">
                ~{activeOrder.remaining_eta_minutes}m left
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onOpenOrders}
            className="mt-3 w-full py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-700 transition"
          >
            Track Live Timeline →
          </button>
        </div>
      )}
    </div>
  );
}
