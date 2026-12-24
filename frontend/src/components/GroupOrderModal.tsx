"use client";

import { useEffect, useState } from "react";
import { X, RefreshCw, Trash2, ShieldAlert } from "lucide-react";
import { apiFetch } from "@/lib/api";
import type {
  Cart,
  Dish,
  GroupSession,
  RestaurantSummary,
  UserProfile,
} from "@/lib/types";
import { formatInr } from "@/lib/foodImages";
import type { ToastTone } from "@/components/ToastStack";

interface GroupOrderModalProps {
  token: string;
  user: UserProfile;
  onClose: () => void;
  onMergedCart: (cart: Cart) => void;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function GroupOrderModal({
  token,
  user,
  onClose,
  onMergedCart,
  onNotify,
}: GroupOrderModalProps) {
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [selectedRest, setSelectedRest] = useState("");
  const [title, setTitle] = useState("Team Sprint Lunch");
  const [session, setSession] = useState<GroupSession | null>(null);
  const [hostMenuMap, setHostMenuMap] = useState<Record<string, Dish>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<{ restaurants: RestaurantSummary[] }>(
      `/api/restaurants?city=${encodeURIComponent(
        user.city
      )}&include_closed=false&limit=25`,
      { token }
    )
      .then((res) => {
        setRestaurants(res.restaurants);
        if (res.restaurants.length > 0) setSelectedRest(res.restaurants[0].id);
      })
      .catch(() => {});
  }, [user.city, token]);

  // Fetch host-evaluated menu for the active group restaurant so we can flag host diet/allergen conflicts inline
  useEffect(() => {
    if (!session?.restaurant_id) {
      setHostMenuMap({});
      return;
    }
    apiFetch<{ dishes: Dish[] }>(
      `/api/restaurants/${session.restaurant_id}/menu`,
      { token }
    )
      .then((res) => {
        const map: Record<string, Dish> = {};
        res.dishes.forEach((d) => {
          map[d.id] = d;
        });
        setHostMenuMap(map);
      })
      .catch(() => {});
  }, [session?.restaurant_id, token]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedRest) return;
    setLoading(true);
    setError(null);
    try {
      const gs = await apiFetch<GroupSession>("/api/groups", {
        method: "POST",
        token,
        body: {
          restaurant_id: selectedRest,
          title: title.trim() || "Group Order",
        },
      });
      setSession(gs);
      onNotify("Group link created", "ok");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create group");
    } finally {
      setLoading(false);
    }
  }

  async function handleRefresh() {
    if (!session) return;
    try {
      const gs = await apiFetch<GroupSession>(`/api/groups/${session.code}`);
      setSession(gs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to refresh group");
    }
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
      onNotify("Item removed from group");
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
    <div
      className="fixed inset-0 z-50 bg-[#161412]/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-[#E8E0D5] shadow-elevated max-w-xl w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E8E0D5] flex items-center justify-between">
          <div>
            <h2 className="font-display font-semibold text-lg text-[#1C1917]">
              Group Order
            </h2>
            <p className="text-xs text-[#57534E]">
              Friends add dishes via link without signing in.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close group order modal"
            className="p-2 rounded-lg hover:bg-[#F4EFE6] text-[#57534E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-4">
          {!session ? (
            <form onSubmit={handleCreate} className="space-y-4">
              {error ? (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-red-200 text-xs text-red-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="grp-title"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Group Title
                </label>
                <input
                  id="grp-title"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                />
              </div>

              <div>
                <label
                  htmlFor="grp-rest"
                  className="block text-xs font-semibold text-[#57534E] mb-1"
                >
                  Kitchen ({user.city})
                </label>
                <select
                  id="grp-rest"
                  value={selectedRest}
                  onChange={(e) => setSelectedRest(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                >
                  {restaurants.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.cuisine} · ★{r.rating})
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="submit"
                disabled={loading || !selectedRest}
                className="w-full py-3 rounded-xl btn-primary font-semibold text-sm min-h-[44px] disabled:opacity-50 cursor-pointer"
              >
                {loading ? "Creating..." : "Create Shareable Link"}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E8E0D5] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-semibold text-base text-[#1C1917] truncate">
                      {session.title}
                    </div>
                    <div className="text-xs text-[#57534E]">
                      {session.restaurant_name} · Active for 6 hours
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold shrink-0 ${
                      session.status === "OPEN"
                        ? "bg-emerald-50 text-[#059669]"
                        : "bg-stone-200 text-[#57534E]"
                    }`}
                  >
                    {session.status}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <div
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-white border border-[#E8E0D5] font-mono text-xs text-[#1C1917] truncate"
                    title={shareUrl}
                  >
                    {shareUrl}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(shareUrl);
                      onNotify("Group link copied to clipboard", "ok");
                    }}
                    className="px-3 py-2 rounded-lg bg-[#F4EFE6] hover:bg-stone-200 text-xs font-semibold text-[#1C1917] shrink-0 cursor-pointer"
                  >
                    Copy
                  </button>
                  <a
                    href={`/group/${session.code}`}
                    target="_blank"
                    rel="noreferrer"
                    className="px-3 py-2 rounded-lg bg-[#161412] hover:bg-stone-800 text-white text-xs font-semibold shrink-0"
                  >
                    Open friend view
                  </a>
                </div>
              </div>

              {error ? (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-red-200 text-xs text-red-900 flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 text-[#DC2626] shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              ) : null}

              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-[#57534E]">
                    Friends&apos; Picks ({session.items.length})
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleRefresh}
                      className="text-xs font-semibold text-[#57534E] hover:text-[#1C1917] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" /> Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSession(null);
                        setError(null);
                      }}
                      className="text-xs font-semibold text-[#C2410C] hover:underline cursor-pointer"
                    >
                      Start New Group
                    </button>
                  </div>
                </div>

                <div className="rounded-xl border border-[#E8E0D5] px-3.5 bg-white max-h-56 overflow-y-auto">
                  {session.items.length === 0 ? (
                    <div className="py-6 text-center text-xs text-[#57534E]">
                      Waiting for friends to add dishes.
                    </div>
                  ) : (
                    session.items.map((p) => {
                      const dishObj = hostMenuMap[p.dish_id];
                      const conflict = dishObj ? !dishObj.safe_for_user : false;
                      return (
                        <div
                          key={p.id}
                          className="py-2.5 border-b border-[#E8E0D5] last:border-0 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="w-6 h-6 rounded-full bg-[#F4EFE6] text-[10px] font-bold text-[#1C1917] flex items-center justify-center shrink-0">
                                {getInitials(p.participant_name)}
                              </span>
                              <span className="text-xs font-semibold text-[#1C1917]">
                                {p.participant_name}
                              </span>
                              {conflict ? (
                                <span
                                  className="px-1.5 py-0.5 rounded bg-[#FEF2F2] text-[#DC2626] text-[10px] font-semibold"
                                  title={dishObj?.blocked_reasons?.[0]}
                                >
                                  Safety Conflict
                                </span>
                              ) : null}
                            </div>
                            <div className="text-xs text-[#57534E] mt-0.5 pl-8">
                              {p.quantity} × {p.dish_name}
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-mono text-xs font-semibold tabular-nums text-[#1C1917]">
                              {formatInr(p.line_total)}
                            </span>
                            {session.status === "OPEN" ? (
                              <button
                                type="button"
                                onClick={() => handleRemoveItem(p.id)}
                                aria-label={`Remove ${p.dish_name}`}
                                title="Remove item"
                                className="p-1.5 rounded hover:bg-[#FEF2F2] text-[#57534E] hover:text-[#DC2626] transition cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {session.status === "OPEN" ? (
                <button
                  type="button"
                  onClick={handleMerge}
                  disabled={loading || session.items.length === 0}
                  className="w-full py-3 rounded-xl btn-primary font-semibold text-sm min-h-[44px] disabled:opacity-40 cursor-pointer"
                >
                  {loading
                    ? "Merging..."
                    : `Merge ${formatInr(session.subtotal)} into My Cart`}
                </button>
              ) : (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 font-semibold text-center">
                  Merged into your Live Cart.
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
