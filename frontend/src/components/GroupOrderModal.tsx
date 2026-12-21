"use client";

import { useEffect, useState } from "react";
import { X, Users, Copy, Check, RefreshCw, ShoppingBag } from "lucide-react";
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
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2 font-bold text-slate-900 text-sm">
            <Users className="w-4 h-4 text-[#fc8019]" /> Group Order (Shareable
            Link)
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
              {error}
            </div>
          )}

          {!session ? (
            <>
              <p className="text-xs text-slate-600">
                Start a shared group link so friends can add their own dishes
                (with per-person allergen & diet guardrails) before you check
                out together.
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Group Order Name
                </label>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Choose Open Restaurant in {city}
                </label>
                <select
                  value={selectedRest}
                  onChange={(e) => setSelectedRest(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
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
                className="w-full py-2.5 rounded-xl bg-[#fc8019] hover:bg-orange-600 text-white font-semibold text-sm transition"
              >
                {loading ? "Creating..." : "Create Shareable Group Link"}
              </button>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-3.5 rounded-xl bg-orange-50 border border-orange-200 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-orange-900">
                    {session.title} · {session.restaurant_name}
                  </span>
                  <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-white text-orange-700">
                    {session.code}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    readOnly
                    value={shareUrl}
                    className="flex-1 px-2.5 py-1.5 text-xs font-mono bg-white border border-orange-200 rounded-lg text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard.writeText(shareUrl);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 2000);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-[#fc8019] text-white text-xs font-semibold flex items-center gap-1"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-bold text-slate-700">
                    Friends&apos; Items ({session.items.length})
                  </span>
                  <button
                    type="button"
                    onClick={handleRefresh}
                    className="text-xs text-slate-500 hover:text-slate-800 flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" /> Refresh
                  </button>
                </div>

                {session.items.length === 0 ? (
                  <p className="text-xs text-slate-400 italic py-4 text-center border border-dashed border-slate-200 rounded-xl">
                    Waiting for friends to open the link and add dishes...
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {session.items.map((it) => (
                      <div
                        key={it.id}
                        className="flex items-center justify-between p-2 rounded-lg bg-slate-50 text-xs"
                      >
                        <div>
                          <span className="font-bold text-slate-800">
                            {it.participant_name}
                          </span>{" "}
                          added {it.quantity}× {it.dish_name}
                        </div>
                        <span className="font-semibold text-slate-700">
                          ₹{it.line_total}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleMerge}
                disabled={loading || session.items.length === 0}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 disabled:opacity-40 transition"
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
