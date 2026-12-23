"use client";

import { memo } from "react";
import {
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  AlertTriangle,
  Clock,
  Sparkles,
  Truck,
  ArrowRight,
  Lock,
} from "lucide-react";
import type { Cart, Order } from "@/lib/types";
import { DietMark } from "@/components/DietMark";

interface CartPanelProps {
  cart: Cart;
  activeOrder: Order | null;
  onUpdateQty: (dishId: string, newQty: number) => void;
  onClearCart: () => void;
  onAskPreview: () => void;
  onOpenOrders: () => void;
}

const FREE_DELIVERY_THRESHOLD = 499;

export const CartPanel = memo(function CartPanel({
  cart,
  activeOrder,
  onUpdateQty,
  onClearCart,
  onAskPreview,
  onOpenOrders,
}: CartPanelProps) {
  const remainingForFree = Math.max(0, FREE_DELIVERY_THRESHOLD - cart.subtotal);
  const freePct = Math.min(
    100,
    Math.round((cart.subtotal / FREE_DELIVERY_THRESHOLD) * 100)
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Tactile Kitchen Receipt Card */}
      <div className="surface-card rounded-3xl overflow-hidden flex flex-col">
        <div className="px-5 py-4 border-b border-[#F4EFE6] flex items-center justify-between bg-gradient-to-r from-[#FAF7F2] to-white">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-orange-100/80 text-[#EA580C] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-display font-semibold text-base text-[#1C1917] leading-tight">
                Live Cart
              </h2>
              <p className="text-[11px] text-[#78716C]">
                {cart.item_count > 0
                  ? `${cart.item_count} ${cart.item_count === 1 ? "item" : "items"} synced via MCP`
                  : "Synced in real time"}
              </p>
            </div>
          </div>

          {cart.items.length > 0 ? (
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs font-semibold text-[#78716C] hover:text-red-600 flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-red-50 transition cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> Clear
            </button>
          ) : null}
        </div>

        <div className="p-5 flex-1 overflow-y-auto max-h-[460px]">
          {cart.items.length === 0 ? (
            <div className="py-10 text-center space-y-2.5">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] flex items-center justify-center text-[#D6CCC0]">
                <ShoppingBag className="w-6 h-6" />
              </div>
              <p className="font-display text-base font-medium text-[#1C1917]">
                Your plate is empty
              </p>
              <p className="text-xs text-[#78716C] max-w-[220px] mx-auto leading-relaxed">
                Tell Genie what you&apos;re craving — items appear here the moment
                an MCP tool adds them.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Restaurant Header */}
              {cart.restaurant_name ? (
                <div className="p-3 rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[#1C1917] truncate">
                      {cart.restaurant_name}
                    </div>
                    {cart.eta_minutes ? (
                      <div className="text-[11px] text-[#57534E] flex items-center gap-1 mt-0.5">
                        <Clock className="w-3 h-3 text-[#EA580C]" />
                        Estimated arrival ~{cart.eta_minutes} mins
                      </div>
                    ) : null}
                  </div>
                  <span
                    className={`shrink-0 text-[10px] font-bold px-2.5 py-1 rounded-full flex items-center gap-1 ${
                      cart.restaurant_is_open === false
                        ? "bg-red-100 text-red-700"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {cart.restaurant_is_open === false ? (
                      <>
                        <Lock className="w-2.5 h-2.5" /> Closed
                      </>
                    ) : (
                      "Open"
                    )}
                  </span>
                </div>
              ) : null}

              {/* Free Delivery Progress */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#57534E] flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5 text-[#EA580C]" />
                    {remainingForFree === 0
                      ? "FREE delivery unlocked!"
                      : `Add ₹${remainingForFree} for FREE delivery`}
                  </span>
                  <span className="font-mono text-[10px] text-[#78716C]">
                    {freePct}%
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-[#F4EFE6] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      remainingForFree === 0 ? "bg-emerald-500" : "bg-[#FC8019]"
                    }`}
                    style={{ width: `${freePct}%` }}
                  />
                </div>
              </div>

              {/* Cart Items */}
              <div className="space-y-3">
                {cart.items.map((item) => (
                  <div
                    key={item.dish_id}
                    className="flex items-start justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <DietMark vegType={item.veg_type} size="xs" />
                        <span className="font-semibold text-[#1C1917] truncate">
                          {item.dish_name}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#78716C] mt-0.5 pl-5 font-mono">
                        ₹{item.unit_price}
                        {item.jain_friendly ? (
                          <span className="font-sans ml-1.5 text-teal-700 font-semibold">
                            · Jain
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="inline-flex items-center rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(item.dish_id, item.quantity - 1)
                          }
                          aria-label={`Decrease quantity of ${item.dish_name}`}
                          className="p-1.5 hover:bg-white rounded-l-xl text-[#57534E] hover:text-[#1C1917] transition cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="px-2 font-mono font-bold text-[#1C1917]">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQty(item.dish_id, item.quantity + 1)
                          }
                          aria-label={`Increase quantity of ${item.dish_name}`}
                          className="p-1.5 hover:bg-white rounded-r-xl text-[#EA580C] transition cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="font-mono font-bold text-[#1C1917] w-14 text-right">
                        ₹{item.line_total}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Guardrail / Budget Warnings */}
              {cart.warnings.length > 0 ? (
                <div className="space-y-1.5">
                  {cart.warnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-2xl bg-amber-50 border border-amber-200/90 text-amber-900 text-[11px] font-medium flex items-start gap-2 leading-relaxed"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              ) : null}

              {/* Receipt Totals */}
              <div className="pt-3.5 border-t border-dashed border-[#D6CCC0] space-y-1.5 text-xs">
                <div className="flex justify-between text-[#57534E]">
                  <span>Item subtotal</span>
                  <span className="font-mono">₹{cart.subtotal}</span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>Delivery partner fee</span>
                  <span
                    className={`font-mono ${
                      cart.delivery_fee === 0
                        ? "text-emerald-600 font-bold"
                        : ""
                    }`}
                  >
                    {cart.delivery_fee === 0 ? "FREE" : `₹${cart.delivery_fee}`}
                  </span>
                </div>
                <div className="flex justify-between text-[#57534E]">
                  <span>GST &amp; taxes (5%)</span>
                  <span className="font-mono">₹{cart.tax}</span>
                </div>
                <div className="flex justify-between items-baseline pt-2.5 border-t border-[#F4EFE6]">
                  <span className="font-bold text-sm text-[#1C1917]">
                    To Pay
                  </span>
                  <span className="font-mono font-extrabold text-base text-[#1C1917]">
                    ₹{cart.total}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onAskPreview}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#FC8019] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-bold text-xs flex items-center justify-center gap-1.5 shadow-md shadow-orange-500/20 transition cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Preview Order with Genie
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Live Order Pulse Card */}
      {activeOrder ? (
        <div className="rounded-3xl bg-[#161412] text-white p-5 shadow-lg border border-stone-800 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-400">
              <span className="relative flex h-2.5 w-2.5">
                {activeOrder.status !== "DELIVERED" &&
                activeOrder.status !== "CANCELLED" ? (
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                ) : null}
                <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500" />
              </span>
              Live Order Pulse
            </span>
            <span className="font-mono text-[11px] text-stone-400">
              {activeOrder.order_id}
            </span>
          </div>

          <div>
            <div className="text-sm font-bold text-white">
              {activeOrder.restaurant_name}
            </div>
            <div className="text-xs text-stone-400 mt-0.5 font-mono">
              ₹{activeOrder.total} · {activeOrder.items.length}{" "}
              {activeOrder.items.length === 1 ? "dish" : "dishes"}
            </div>
          </div>

          <div className="flex items-center justify-between pt-1">
            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-[#FC8019]/20 text-orange-300 border border-[#FC8019]/30">
              {activeOrder.status.replaceAll("_", " ")}
            </span>
            {activeOrder.remaining_eta_minutes > 0 ? (
              <span className="text-xs font-mono text-stone-300">
                ~{activeOrder.remaining_eta_minutes}m left
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={onOpenOrders}
            className="w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition cursor-pointer"
          >
            Track Live Timeline <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      ) : null}
    </div>
  );
});
