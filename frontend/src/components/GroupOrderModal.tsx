"use client";

import { useEffect, useState } from "react";
import {
  X,
  Users,
  Copy,
  Check,
  RefreshCw,
  ShoppingBag,
  ExternalLink,
  Trash2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Cart, GroupSession, RestaurantSummary } from "@/lib/types";

interface GroupOrderModalProps {
  token: string;
  city: string;
  onClose: () => void;
  onMergedCart: (cart: Cart) => void;
}

export function GroupOrderModal({
  token,
  city,
  onClose,
  onMergedCart,
}: GroupOrderModalProps) {
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [selectedRest, setSelectedRest] = useState("");
  const [title, setTitle] = useState("Team Lunch Feast");
  const [session, setSession] = useState<GroupSession | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ restaurants: RestaurantSummary[] }>(
      `/api/restaurants?city=${encodeURIComponent(city)}&include_closed=false&limit=20`,
      { token }
    )
      .then((res) => {
        setRestaurants(res.restaurants);
        if (res.restaurants.length > 0) setSelectedRest(res.restaurants[0].id);
      })
      .catch(() => {});
  }, [city, token]);

  async function handleCreate() {
    if (!selectedRest) return;
    setLoading(true);
    setError(null);
    try {
      const gs = await apiFetch<GroupSession>("/api/groups", {
        method: "POST",
        token,
        body: { restaurant_id: selectedRest, title },
      });
      setSession(gs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create group");
    } finally {
      setLoading(false);
    }
  }

  async function handleRefresh() {
    if (!session) return;
    const gs = await apiFetch<GroupSession>(`/api/groups/${session.code}`);
    setSession(gs);
  }

  async function handleRemoveItem(itemId: string) {
    if (!session) return;
    setError(null);
    try {
      const gs = await apiFetch<GroupSession>(
        `/api/groups/${session.code}/items/${encodeURIComponent(itemId)}`,
        { method: "DELETE", token }
      );
      setSession(gs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove item");
    }
  }

  async function handleMerge() {
    if (!session) return;
    setLoading(true);
    setError(null);
    try {
      const cart = await apiFetch<Cart>(`/api/groups/${session.code}/merge`, {
        method: "POST",
        token,
      });
      onMergedCart(cart);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Merge failed");
    } finally {
      setLoading(false);
    }
  }

  const shareUrl =
    session && typeof window !== "undefined"
      ? `${window.location.origin}/group/${session.code}`
      : "";

  return (
    <div className="fixed inset-0 z-50 bg-[#161412]/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-[#E8E0D5] w-full max-w-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F4EFE6] bg-[#FAF7F2] flex items-center justify-between">
          <div className="flex items-center gap-2 font-display font-semibold text-[#1C1917] text-base">
            <Users className="w-4 h-4 text-[#EA580C]" /> Group Order
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group order modal"
            className="p-1.5 rounded-xl hover:bg-white text-[#78716C] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-4">
          {error ? (
            <div className="p-3 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          ) : null}

          {!session ? (
            <>
              <p className="text-xs text-[#57534E] leading-relaxed">
                Generate a shareable link so friends can add their own dishes
                with per-person diet &amp; allergen guardrails, then merge every
                pick straight into your cart.
              </p>

              <div>
                <label className="block text-xs font-semibold text-[#44403C] mb-1">
                  Group Session Title
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#44403C] mb-1">
                  Open Kitchen in {city}
                </label>
                <select
                  value={selectedRest}
                  onChange={(e) => setSelectedRest(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                >
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.cuisine} · ★{r.rating})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleCreate}
                disabled={loading || !selectedRest}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#FC8019] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-bold text-sm shadow-md shadow-orange-500/20 transition cursor-pointer"
              >
                {loading ? "Creating..." : "Create Shareable Group Link"}
              </button>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-2xl bg-orange-50/70 border border-orange-200 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#9A3412]">
                    {session.title} · {session.restaurant_name}
                  </span>
                  <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-full bg-white text-[#EA580C] border border-orange-200">
                    {session.code}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={shareUrl}
                    className="flex-1 px-3 py-2 text-xs font-mono bg-white border border-orange-200 rounded-xl text-[#44403C]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(shareUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="px-3.5 py-2 rounded-xl bg-[#161412] text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
                <a
                  href={`/group/${session.code}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#EA580C] hover:underline"
                >
                  Open friend view in new tab <ExternalLink className="w-3 h-3" />
                </a>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-[#1C1917]">
                    Friends&apos; Picks ({session.items.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleRefresh}
                    className="text-xs text-[#57534E] hover:text-[#1C1917] font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </button>
                </div>

                {session.items.length === 0 ? (
                  <p className="text-xs text-[#78716C] italic py-5 text-center border border-dashed border-[#D6CCC0] rounded-2xl bg-[#FAF7F2]">
                    Waiting for friends to join and add dishes...
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {session.items.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between p-2.5 rounded-xl bg-[#FAF7F2] border border-[#E8E0D5] text-xs"
                      >
                        <div>
                          <span className="font-bold text-[#1C1917]">
                            {it.participant_name}
                          </span>{" "}
                          <span className="text-[#57534E]">
                            added {it.quantity}× {it.dish_name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="font-mono font-bold text-[#1C1917]">
                            ₹{it.line_total}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveItem(it.id)}
                            aria-label={`Remove ${it.dish_name} from group`}
                            title="Remove item"
                            className="p-1 rounded-lg text-[#78716C] hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleMerge}
                disabled={loading || session.items.length === 0}
                className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm flex items-center justify-center gap-2 disabled:opacity-40 transition cursor-pointer"
              >
                <ShoppingBag className="w-4 h-4" /> Merge ₹{session.subtotal}{" "}
                into My Cart
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
