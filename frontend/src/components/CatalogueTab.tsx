"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Search,
  Shield,
  ShieldCheck,
  ShieldX,
  ChevronDown,
  ChevronUp,
  MessageSquare,
  Loader2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Cart, Dish, RestaurantSummary, UserProfile } from "@/lib/types";
import { DietMark } from "@/components/DietMark";
import {
  dietLabel,
  formatInr,
  getCuisineImage,
  priceBandLabel,
  spiceMeta,
} from "@/lib/foodImages";
import type { ToastTone } from "@/components/ToastStack";

interface CatalogueTabProps {
  token: string;
  user: UserProfile;
  onCartUpdated: (cart: Cart) => void;
  onOpenChat: () => void;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

export function CatalogueTab({
  token,
  user,
  onCartUpdated,
  onOpenChat,
  onNotify,
}: CatalogueTabProps) {
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("all");
  const [spiceFilter, setSpiceFilter] = useState<"all" | "mild" | "spicy">(
    "all"
  );
  const [vegOnly, setVegOnly] = useState(false);
  const [jainOnly, setJainOnly] = useState(false);
  const [showClosed, setShowClosed] = useState(true);
  const [maxPrice, setMaxPrice] = useState<number>(2500);
  const [maxEta, setMaxEta] = useState<number>(60);

  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [menuCache, setMenuCache] = useState<Record<string, Dish[]>>({});
  const [loadingList, setLoadingList] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMenuId, setLoadingMenuId] = useState<string | null>(null);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);

  const profileKey = `${user.city}|${user.diet}|${user.allergens.join(",")}`;

  useEffect(() => {
    let active = true;
    setLoadingList(true);
    setLoadError(null);
    setMenuCache({});

    const params = new URLSearchParams({
      city: user.city,
      include_closed: "true",
      limit: "30",
    });

    apiFetch<{ restaurants: RestaurantSummary[] }>(
      `/api/restaurants?${params.toString()}`,
      { token }
    )
      .then((res) => {
        if (!active) return;
        setRestaurants(res.restaurants);
        const firstOpen =
          res.restaurants.find((r) => r.is_open) || res.restaurants[0] || null;
        setExpandedId(firstOpen ? firstOpen.id : null);
      })
      .catch((err) => {
        if (active) {
          setRestaurants([]);
          setLoadError(
            err instanceof Error ? err.message : "Failed to load kitchens"
          );
        }
      })
      .finally(() => {
        if (active) setLoadingList(false);
      });

    return () => {
      active = false;
    };
  }, [token, profileKey, user.city]);

  useEffect(() => {
    if (!expandedId || menuCache[expandedId]) return;
    let active = true;
    setLoadingMenuId(expandedId);

    apiFetch<{ dishes: Dish[] }>(`/api/restaurants/${expandedId}/menu`, {
      token,
    })
      .then((res) => {
        if (!active) return;
        setMenuCache((prev) => ({ ...prev, [expandedId]: res.dishes }));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingMenuId((cur) => (cur === expandedId ? null : cur));
      });

    return () => {
      active = false;
    };
  }, [expandedId, menuCache, token]);

  const cuisineOptions = useMemo(() => {
    const set = new Set<string>();
    restaurants.forEach((r) => set.add(r.cuisine));
    return ["all", ...Array.from(set).sort()];
  }, [restaurants]);

  const filteredRestaurants = useMemo(() => {
    const q = query.trim().toLowerCase();
    return restaurants.filter((r) => {
      if (!showClosed && !r.is_open) return false;
      if (cuisine !== "all" && r.cuisine !== cuisine) return false;
      if (r.eta_minutes > maxEta) return false;

      const dishes = menuCache[r.id] || r.matching_dishes || [];
      if (q) {
        const restMatches =
          r.name.toLowerCase().includes(q) ||
          r.cuisine.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q);
        const dishMatches = dishes.some((d) =>
          d.name.toLowerCase().includes(q)
        );
        if (!restMatches && !dishMatches) return false;
      }
      return true;
    });
  }, [restaurants, showClosed, cuisine, maxEta, query, menuCache]);

  function filterDishesForCard(dishes: Dish[], r: RestaurantSummary): Dish[] {
    const q = query.trim().toLowerCase();
    const restMatches =
      !q ||
      r.name.toLowerCase().includes(q) ||
      r.cuisine.toLowerCase().includes(q);

    return dishes.filter((d) => {
      if (vegOnly && d.veg_type !== "veg") return false;
      if (jainOnly && !d.jain_friendly) return false;
      if (d.price > maxPrice) return false;
      if (spiceFilter === "mild" && d.spice_level > 2) return false;
      if (spiceFilter === "spicy" && d.spice_level < 3) return false;
      if (q && !restMatches && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }

  async function handleAddDish(dish: Dish) {
    setAddingDishId(dish.id);
    try {
      const cart = await apiFetch<Cart>("/api/cart/items", {
        method: "POST",
        token,
        body: { dish_id: dish.id, quantity: 1, replace_cart: true },
      });
      onCartUpdated(cart);
      onNotify(`Added ${dish.name} (${formatInr(dish.price)}) to cart`, "ok");
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Blocked by server guardrail",
        "err"
      );
    } finally {
      setAddingDishId(null);
    }
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917]">
            Kitchens in {user.city}
          </h1>
          <p className="text-xs text-[#57534E] mt-0.5">
            Menus filtered live against your{" "}
            <strong>{dietLabel(user.diet)}</strong> &amp; allergen guardrails.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenChat}
          className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4EFE6] hover:bg-stone-200/80 text-xs font-semibold text-[#1C1917] transition cursor-pointer"
        >
          <MessageSquare className="w-3.5 h-3.5 text-[#C2410C]" />
          Ask Genie Concierge
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-[#E8E0D5] p-3.5 shadow-card space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="relative sm:col-span-2">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search dosa, biryani, paneer, or kitchen..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] placeholder:text-[#78716C] focus:bg-white transition"
            />
          </div>

          <select
            value={cuisine}
            onChange={(e) => setCuisine(e.target.value)}
            aria-label="Filter by cuisine"
            className="px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917]"
          >
            {cuisineOptions.map((c) => (
              <option key={c} value={c}>
                {c === "all" ? "All Cuisines" : c}
              </option>
            ))}
          </select>

          <select
            value={spiceFilter}
            onChange={(e) =>
              setSpiceFilter(e.target.value as "all" | "mild" | "spicy")
            }
            aria-label="Filter by spice level"
            className="px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917]"
          >
            <option value="all">Any Spice</option>
            <option value="mild">Mild (1–2)</option>
            <option value="spicy">Spicy (3–5)</option>
          </select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setVegOnly((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                vegOnly
                  ? "bg-emerald-50 border-[#059669] text-[#059669]"
                  : "bg-white border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              Veg Only
            </button>
            <button
              type="button"
              onClick={() => setJainOnly((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                jainOnly
                  ? "bg-emerald-50 border-[#059669] text-[#059669]"
                  : "bg-white border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              Jain Only
            </button>
            <button
              type="button"
              onClick={() => setShowClosed((v) => !v)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                showClosed
                  ? "bg-[#161412] border-[#161412] text-white"
                  : "bg-white border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              Show Closed
            </button>
          </div>

          <div className="flex items-center gap-3 text-xs text-[#57534E] font-mono">
            <label className="flex items-center gap-1.5">
              Max ₹
              <input
                type="number"
                min={100}
                max={5000}
                step={50}
                value={maxPrice}
                onChange={(e) => setMaxPrice(Number(e.target.value) || 2500)}
                className="w-20 px-2 py-1 rounded-lg bg-[#F4EFE6] border border-[#E8E0D5] text-[#1C1917]"
              />
            </label>
            <label className="flex items-center gap-1.5">
              ETA ≤
              <input
                type="number"
                min={15}
                max={90}
                step={5}
                value={maxEta}
                onChange={(e) => setMaxEta(Number(e.target.value) || 60)}
                className="w-14 px-2 py-1 rounded-lg bg-[#F4EFE6] border border-[#E8E0D5] text-[#1C1917]"
              />
              m
            </label>
          </div>
        </div>
      </div>

      {/* Restaurant Cards */}
      {loadingList ? (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-10 text-center text-sm text-[#57534E] flex items-center justify-center gap-2 shadow-card">
          <Loader2 className="w-4 h-4 animate-spin text-[#EA580C]" />
          Loading kitchens in {user.city}...
        </div>
      ) : loadError ? (
        <div className="bg-[#FEF2F2] rounded-2xl border border-red-200 p-6 text-center text-sm text-red-900 shadow-card">
          Could not load kitchens: {loadError}
        </div>
      ) : filteredRestaurants.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#E8E0D5] p-10 text-center text-sm text-[#57534E] shadow-card">
          No kitchens match your filters in {user.city}.
        </div>
      ) : (
        <div className="space-y-4">
          {filteredRestaurants.map((r) => {
            const isExp = expandedId === r.id;
            const fullDishes = menuCache[r.id];
            const loadedDishes = fullDishes || r.matching_dishes || [];
            const visibleDishes = isExp
              ? filterDishesForCard(loadedDishes, r)
              : loadedDishes;
            const safeCount = loadedDishes.filter((d) => d.safe_for_user).length;
            const coverImg = getCuisineImage(r.cuisine, r.name, r.id);

            return (
              <article
                key={r.id}
                className="bg-white rounded-2xl border border-[#E8E0D5] shadow-card overflow-hidden"
              >
                <div className="flex flex-col sm:flex-row">
                  {/* Real Food Cover Photo */}
                  <div className="relative sm:w-56 h-44 sm:h-auto shrink-0 overflow-hidden bg-stone-200">
                    <img
                      src={coverImg}
                      alt={r.name}
                      className={`w-full h-full object-cover ${
                        !r.is_open ? "grayscale opacity-75" : ""
                      }`}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/65 via-transparent to-transparent" />
                    <div className="absolute top-2.5 left-2.5 flex gap-1.5">
                      {!r.is_open ? (
                        <span className="px-2 py-0.5 rounded-md bg-[#161412]/90 text-white text-[11px] font-semibold">
                          Closed
                        </span>
                      ) : null}
                      {r.injection_detected ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#161412]/85 text-stone-100 text-[10px] font-medium">
                          <Shield className="w-3 h-3 text-[#059669]" />
                          Sanitized
                        </span>
                      ) : null}
                    </div>
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 flex items-center justify-between text-white text-xs font-semibold">
                      <span className="px-1.5 py-0.5 rounded bg-[#059669] text-white font-mono text-[11px]">
                        ★ {r.rating}
                      </span>
                      <span className="font-mono text-[11px] bg-black/55 backdrop-blur-xs px-2 py-0.5 rounded">
                        {r.eta_minutes} mins
                      </span>
                    </div>
                  </div>

                  {/* Restaurant Summary */}
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExp ? null : r.id)}
                    className="flex-1 p-4 sm:p-5 text-left flex flex-col justify-between hover:bg-[#FAF7F2]/40 transition-colors cursor-pointer"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="font-display font-semibold text-lg text-[#1C1917] leading-snug">
                              {r.name}
                            </h3>
                            <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#F4EFE6] text-[#78716C]">
                              {r.id}
                            </span>
                          </div>
                          <div className="text-xs text-[#57534E] mt-0.5">
                            {r.cuisine} · {r.city} · {r.open_hours}
                          </div>
                        </div>
                        <span className="text-xs font-mono text-[#57534E] shrink-0 tabular-nums">
                          {r.distance_km} km
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#57534E] mt-3">
                        <span>{priceBandLabel(r.price_band)}</span>
                        <span>·</span>
                        <span className="text-[#059669] font-semibold">
                          {fullDishes
                            ? `${safeCount}/${fullDishes.length} safe dishes`
                            : `${safeCount} matching safe picks`}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#E8E0D5] flex items-center justify-between text-xs font-semibold text-[#C2410C]">
                      <span>{isExp ? "Hide Menu" : "Browse Menu"}</span>
                      {isExp ? (
                        <ChevronUp className="w-4 h-4" />
                      ) : (
                        <ChevronDown className="w-4 h-4" />
                      )}
                    </div>
                  </button>
                </div>

                {/* Expanded Menu */}
                {isExp ? (
                  <div className="bg-white border-t border-[#E8E0D5]">
                    <div className="px-4 py-2.5 bg-[#FAF7F2] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-[#059669] flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {fullDishes
                          ? `${safeCount} of ${fullDishes.length} dishes safe for your profile`
                          : "Loading full menu..."}
                      </span>
                      {r.injection_detected ? (
                        <span className="text-[11px] text-[#57534E]">
                          Untrusted prompt text in kitchen description was
                          sanitized automatically.
                        </span>
                      ) : r.untrusted_text ? (
                        <span className="text-[11px] text-[#78716C] truncate max-w-md">
                          {r.untrusted_text}
                        </span>
                      ) : null}
                    </div>

                    {loadingMenuId === r.id && !fullDishes ? (
                      <div className="p-6 text-center text-xs text-[#57534E] flex items-center justify-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EA580C]" />
                        Checking dishes against your safety profile...
                      </div>
                    ) : visibleDishes.length === 0 ? (
                      <div className="p-6 text-center text-xs text-[#78716C]">
                        No dishes in this kitchen match the active filters.
                      </div>
                    ) : (
                      visibleDishes.map((dd) => {
                        const blocked = !dd.safe_for_user;
                        const lockedClosed = !r.is_open;
                        const spice = spiceMeta(dd.spice_level);
                        const dishImg = getCuisineImage(r.cuisine, dd.name, dd.id);

                        return (
                          <div
                            key={dd.id}
                            className={`content-auto p-4 border-t border-[#E8E0D5] flex items-start justify-between gap-4 ${
                              blocked
                                ? "opacity-65 bg-red-50/25"
                                : "hover:bg-[#FAF7F2]/50"
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <DietMark vegType={dd.veg_type} size="sm" />
                                {dd.rating >= 4.7 ? (
                                  <span className="text-[11px] font-bold text-[#C2410C]">
                                    ★ Bestseller
                                  </span>
                                ) : null}
                                {dd.jain_friendly ? (
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[10px] font-bold text-[#059669]">
                                    Jain
                                  </span>
                                ) : null}
                                <span className="font-mono text-[10px] text-[#78716C]">
                                  {dd.id}
                                </span>
                              </div>

                              <div className="font-semibold text-[15px] text-[#1C1917] mt-1">
                                {dd.name}
                              </div>

                              <div className="flex flex-wrap items-center gap-2.5 mt-1">
                                <span className="font-mono text-sm font-bold text-[#1C1917] tabular-nums">
                                  {formatInr(dd.price)}
                                </span>

                                <span
                                  className={`inline-flex items-center gap-1.5 text-[11px] font-medium ${spice.textColor}`}
                                  title={`Spice ${dd.spice_level}/5`}
                                >
                                  <span className="inline-flex gap-0.5 items-end">
                                    {[1, 2, 3, 4, 5].map((lvl) => (
                                      <span
                                        key={lvl}
                                        className={`inline-block w-1 h-2.5 rounded-full ${
                                          lvl <= dd.spice_level
                                            ? spice.barColor
                                            : "bg-stone-200"
                                        }`}
                                      />
                                    ))}
                                  </span>
                                  <span>{spice.label}</span>
                                </span>

                                <span className="font-mono text-[11px] text-[#78716C]">
                                  ~{dd.eta_minutes}m
                                </span>

                                {dd.allergens.map((a) => {
                                  const isConf = user.allergens.includes(a);
                                  return (
                                    <span
                                      key={a}
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                        isConf
                                          ? "bg-[#DC2626] text-white"
                                          : "bg-[#F4EFE6] text-[#57534E]"
                                      }`}
                                    >
                                      {a.replace("_", " ")}
                                    </span>
                                  );
                                })}
                              </div>

                              {blocked && dd.blocked_reasons.length > 0 ? (
                                <div className="mt-2 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#FEF2F2] border border-red-200 text-xs font-medium text-[#DC2626]">
                                  <ShieldX className="w-3.5 h-3.5 shrink-0" />
                                  <span>{dd.blocked_reasons[0]}</span>
                                </div>
                              ) : null}
                            </div>

                            <div className="flex flex-col items-center gap-2 shrink-0 w-24">
                              <img
                                src={dishImg}
                                alt={dd.name}
                                className={`w-24 h-20 rounded-xl object-cover border border-[#E8E0D5] ${
                                  blocked || lockedClosed ? "grayscale" : ""
                                }`}
                              />
                              {lockedClosed ? (
                                <span className="w-full text-center py-1.5 rounded-lg bg-[#F4EFE6] text-[11px] font-semibold text-[#57534E]">
                                  Closed
                                </span>
                              ) : blocked ? (
                                <button
                                  type="button"
                                  disabled
                                  className="w-full py-1.5 rounded-lg bg-[#F4EFE6] border border-[#E8E0D5] text-xs font-semibold text-[#78716C] cursor-not-allowed"
                                >
                                  Blocked
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={addingDishId === dd.id}
                                  onClick={() => handleAddDish(dd)}
                                  className="w-full py-1.5 rounded-lg bg-white hover:bg-[#EA580C] hover:text-white border border-[#EA580C] text-[#C2410C] font-bold text-xs shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                                >
                                  {addingDishId === dd.id ? "..." : "ADD +"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
