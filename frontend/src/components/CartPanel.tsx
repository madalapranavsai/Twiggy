"use client";

import { memo } from "react";
import {
  ShoppingBag,
  Lock,
  ShieldAlert,
  Wallet,
  ArrowRight,
  AlertTriangle,
} from "lucide-react";
import type { Cart, Order } from "@/lib/types";
import { DietMark } from "@/components/DietMark";
import { formatInr } from "@/lib/foodImages";

interface CartPanelProps {
  cart: Cart;
  userBudget: number;
  userCity: string;
  activeOrder: Order | null;
  onUpdateQty: (dishId: string, newQty: number) => void;
  onClearCart: () => void;
  onAskPreview: () => void;
  onOpenOrders: () => void;
}

const FREE_DELIVERY_THRESHOLD = 499;

export const CartPanel = memo(function CartPanel({
  cart,
  userBudget,
  userCity,
  activeOrder,
  onUpdateQty,
  onClearCart,
  onAskPreview,
  onOpenOrders,
}: CartPanelProps) {
  const freeRemain = Math.max(0, FREE_DELIVERY_THRESHOLD - cart.subtotal);
  const freePct = Math.min(
    100,
    Math.round((cart.subtotal / FREE_DELIVERY_THRESHOLD) * 100)
  );
  const isClosed = cart.restaurant_is_open === false;
  const isHighValue = cart.total > 2000;
  const isOverBudget = !isHighValue && cart.total > userBudget && cart.total > 0;

  return (
    <div className="space-y-3.5">
      {/* Live Kitchen Receipt Card */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] shadow-receipt overflow-hidden">
        <div className="px-4 py-3 border-b border-[#E8E0D5] flex items-center justify-between bg-[#FAF7F2]/50">
          <div className="flex items-center gap-2">
            <span className="font-display font-semibold text-sm text-[#1C1917]">
              Your Cart
            </span>
            <span className="text-[11px] font-mono text-[#57534E]">
              ({cart.item_count})
            </span>
          </div>
          {cart.item_count > 0 ? (
            <button
              type="button"
              onClick={onClearCart}
              className="text-xs font-medium text-[#57534E] hover:text-[#DC2626] transition cursor-pointer"
            >
              Clear
            </button>
          ) : null}
        </div>

        {cart.items.length === 0 ? (
          <div className="py-10 px-5 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[#F4EFE6] flex items-center justify-center text-[#78716C] mb-3">
              <ShoppingBag className="w-5 h-5" />
            </div>
            <div className="font-display font-semibold text-sm text-[#1C1917]">
              Your cart is empty
            </div>
            <p className="text-xs text-[#57534E] mt-1 leading-relaxed">
              Add dishes from kitchens or ask Genie Concierge to build your meal.
            </p>
          </div>
        ) : (
          <div className="p-4 space-y-3.5">
            {/* Kitchen Header */}
            {cart.restaurant_name ? (
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[#E8E0D5]">
                <div className="min-w-0">
                  <div className="font-display font-semibold text-sm text-[#1C1917] truncate">
                    {cart.restaurant_name}
                  </div>
                  <div className="text-[11px] text-[#57534E]">
                    ~{cart.eta_minutes || 25} mins · {userCity}
                  </div>
                </div>
                <span
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold shrink-0 ${
                    isClosed
                      ? "bg-[#FEF2F2] text-[#DC2626]"
                      : "bg-emerald-50 text-[#059669]"
                  }`}
                >
                  {isClosed ? "Closed" : "Open"}
                </span>
              </div>
            ) : null}

            {/* Free Delivery Progress */}
            <div>
              <div className="flex justify-between text-[11px] font-medium mb-1">
                <span
                  className={
                    freeRemain === 0
                      ? "text-[#059669] font-semibold"
                      : "text-[#57534E]"
                  }
                >
                  {freeRemain === 0
                    ? "Free delivery unlocked"
                    : `Add ${formatInr(freeRemain)} for free delivery`}
                </span>
                <span className="font-mono text-[#78716C]">{freePct}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-[#F4EFE6] overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    freeRemain === 0 ? "bg-[#059669]" : "bg-[#EA580C]"
                  }`}
                  style={{ width: `${freePct}%` }}
                />
              </div>
            </div>

            {/* Line Items */}
            <div className="max-h-56 overflow-y-auto">
              {cart.items.map((it) => (
                <div
                  key={it.dish_id}
                  className="py-2.5 border-b border-[#E8E0D5]/70 last:border-0 flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <DietMark vegType={it.veg_type} size="xs" />
                      <span className="text-sm font-medium text-[#1C1917] truncate">
                        {it.dish_name}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#57534E] mt-0.5 font-mono">
                      {formatInr(it.unit_price)}
                      {it.jain_friendly ? " · Jain" : ""}
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5 shrink-0">
                    <div className="inline-flex items-center rounded-lg border border-[#E8E0D5] bg-white">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(it.dish_id, it.quantity - 1)}
                        aria-label={`Decrease quantity of ${it.dish_name}`}
                        className="w-7 h-7 flex items-center justify-center text-[#57534E] hover:text-[#1C1917] font-bold cursor-pointer"
                      >
                        −
                      </button>
                      <span className="w-6 text-center font-mono text-xs font-semibold tabular-nums text-[#1C1917]">
                        {it.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateQty(it.dish_id, Math.min(50, it.quantity + 1))
                        }
                        aria-label={`Increase quantity of ${it.dish_name}`}
                        className="w-7 h-7 flex items-center justify-center text-[#C2410C] hover:text-[#9A3412] font-bold cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                    <span className="font-mono text-xs font-semibold text-[#1C1917] tabular-nums w-14 text-right">
                      {formatInr(it.line_total)}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Guardrail / Budget Warnings */}
            {isClosed ? (
              <div className="p-2.5 rounded-lg bg-[#FEF2F2] border border-red-200 text-red-900 text-xs flex items-start gap-2">
                <Lock className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
                <span>Kitchen closed. Checkout is locked.</span>
              </div>
            ) : null}

            {isHighValue ? (
              <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-amber-300 text-amber-950 text-xs flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <span>
                  <strong>High-value order (&gt;₹2,000)</strong> — requires
                  double confirmation in Genie.
                </span>
              </div>
            ) : isOverBudget ? (
              <div className="p-2.5 rounded-lg bg-[#FFFBEB] border border-amber-200 text-amber-900 text-xs flex items-start gap-2">
                <Wallet className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                <span>
                  {formatInr(cart.total - userBudget)} above your{" "}
                  {formatInr(userBudget)} budget.
                </span>
              </div>
            ) : null}

            {cart.warnings
              .filter(
                (w) =>
                  !w.toLowerCase().includes("budget") &&
                  !w.toLowerCase().includes("2,000") &&
                  !w.toLowerCase().includes("2000") &&
                  !w.toLowerCase().includes("closed")
              )
              .map((w, idx) => (
                <div
                  key={idx}
                  className="p-2.5 rounded-lg bg-[#FFFBEB] border border-amber-200 text-amber-900 text-xs flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}

            {/* Receipt Totals */}
            <div className="pt-3 receipt-dashed space-y-1.5 text-xs">
              <div className="flex justify-between text-[#57534E]">
                <span>Item Total</span>
                <span className="font-mono tabular-nums">
                  {formatInr(cart.subtotal)}
                </span>
              </div>
              <div className="flex justify-between text-[#57534E]">
                <span>Delivery Partner Fee</span>
                <span
                  className={`font-mono tabular-nums ${
                    cart.delivery_fee === 0
                      ? "text-[#059669] font-semibold"
                      : ""
                  }`}
                >
                  {cart.delivery_fee === 0
                    ? "FREE"
                    : formatInr(cart.delivery_fee)}
                </span>
              </div>
              <div className="flex justify-between text-[#57534E]">
                <span>GST (5%)</span>
                <span className="font-mono tabular-nums">
                  {formatInr(cart.tax)}
                </span>
              </div>
              <div className="flex justify-between items-center pt-2.5 border-t border-[#E8E0D5] text-sm font-bold text-[#1C1917]">
                <span>To Pay</span>
                <span className="font-mono text-base tabular-nums">
                  {formatInr(cart.total)}
                </span>
              </div>
            </div>

            <button
              type="button"
              disabled={isClosed}
              onClick={onAskPreview}
              className="w-full py-3 px-4 rounded-xl btn-primary font-semibold text-sm flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-40 cursor-pointer"
            >
              <span>Preview &amp; Confirm Order</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Active Live Order Mini-Card */}
      {activeOrder &&
      activeOrder.status !== "DELIVERED" &&
      activeOrder.status !== "CANCELLED" ? (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 shadow-card">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#059669]">
              <span className="w-2 h-2 rounded-full bg-[#059669] animate-pulse" />
              Live Order
            </span>
            <span className="font-mono text-xs font-semibold text-[#1C1917] tabular-nums">
              ~{activeOrder.remaining_eta_minutes} mins
            </span>
          </div>
          <div className="font-semibold text-sm text-[#1C1917] mt-1">
            {activeOrder.restaurant_name}
          </div>
          <div className="flex items-center justify-between mt-2 text-xs">
            <span className="font-mono text-[#57534E]">
              {activeOrder.order_id} ·{" "}
              {activeOrder.status.replaceAll("_", " ")}
            </span>
            <button
              type="button"
              onClick={onOpenOrders}
              className="font-semibold text-[#C2410C] hover:underline cursor-pointer"
            >
              Track →
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
});
