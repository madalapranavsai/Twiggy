"use client";

import { useEffect, useState } from "react";
import {
  Search,
  Star,
  Clock,
  ShieldAlert,
  ShieldCheck,
  Plus,
  Flame,
  Lock,
  MapPin,
  CheckCircle2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Cart, Dish, RestaurantSummary, UserProfile } from "@/lib/types";
import { DietMark } from "@/components/DietMark";

const CUISINES = [
  "All",
  "South Indian",
  "North Indian",
  "Biryani",
  "Chinese",
  "Street Food",
  "Desserts",
  "Healthy",
  "Seafood",
];

interface CatalogueTabProps {
  token: string;
  user: UserProfile;
  onCartUpdated: (cart: Cart) => void;
}

export function CatalogueTab({
  token,
  user,
  onCartUpdated,
}: CatalogueTabProps) {
  const [query, setQuery] = useState("");
  const [cuisine, setCuisine] = useState("All");
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [safeOnly, setSafeOnly] = useState(false);
  const [restaurants, setRestaurants] = useState<RestaurantSummary[]>([]);
  const [selectedRest, setSelectedRest] = useState<RestaurantSummary | null>(
    null
  );
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [loading, setLoading] = useState(false);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function fetchRestaurants() {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        city: user.city,
        include_closed: "true",
        limit: "25",
      });
      if (query.trim()) params.set("query", query.trim());
      if (cuisine !== "All") params.set("cuisine", cuisine);
      if (maxPrice) params.set("max_price", maxPrice);
      const res = await apiFetch<{ restaurants: RestaurantSummary[] }>(
        `/api/restaurants?${params.toString()}`,
        { token }
      );
      setRestaurants(res.restaurants);
      if (res.restaurants.length > 0) {
        const keep = res.restaurants.find((r) => r.id === selectedRest?.id);
        loadMenu(keep || res.restaurants[0]);
      } else {
        setSelectedRest(null);
        setDishes([]);
      }
    } finally {
      setLoading(false);
    }
  }

  async function loadMenu(r: RestaurantSummary) {
    setSelectedRest(r);
    const res = await apiFetch<{ dishes: Dish[] }>(
      `/api/restaurants/${r.id}/menu`,
      { token }
    );
    setDishes(res.dishes);
  }

  async function handleAdd(dish: Dish) {
    setToast(null);
    try {
      const cart = await apiFetch<Cart>("/api/cart/items", {
        method: "POST",
        token,
        body: { dish_id: dish.id, quantity: 1, replace_cart: true },
      });
      onCartUpdated(cart);
      setToast({
        type: "ok",
        text: `Added ${dish.name} (₹${dish.price}) to your cart`,
      });
    } catch (err) {
      setToast({
        type: "err",
        text: err instanceof Error ? err.message : "Blocked by server guardrail",
      });
    }
  }

  useEffect(() => {
    fetchRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.city, user.diet, user.allergens.join(","), cuisine]);

  const visibleDishes = safeOnly
    ? dishes.filter((d) => d.safe_for_user)
    : dishes;

  return (
    <div className="space-y-4">
      {/* Search & Cuisine Strip */}
      <div className="surface-card rounded-3xl p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="w-4 h-4 text-[#78716C] absolute left-3.5 top-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && fetchRestaurants()}
              placeholder={`Search kitchens or dishes in ${user.city}...`}
              className="w-full pl-10 pr-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C]"
            />
          </div>
          <input
            type="number"
            placeholder="Max ₹"
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            className="w-28 px-3.5 py-2.5 text-sm font-mono bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
          />
          <button
            type="button"
            onClick={() => setSafeOnly((s) => !s)}
            className={`px-3.5 py-2.5 rounded-xl text-xs font-bold border flex items-center gap-1.5 transition cursor-pointer ${
              safeOnly
                ? "bg-emerald-50 border-emerald-300 text-emerald-800"
                : "bg-[#FAF7F2] border-[#E8E0D5] text-[#57534E] hover:bg-white"
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" /> Safe Only
          </button>
          <button
            type="button"
            onClick={fetchRestaurants}
            className="px-5 py-2.5 rounded-xl bg-[#161412] hover:bg-stone-800 text-white text-xs font-bold transition cursor-pointer"
          >
            Search
          </button>
        </div>

        {/* Horizontal Cuisine Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {CUISINES.map((c) => {
            const active = cuisine === c;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCuisine(c)}
                className={`shrink-0 px-3.5 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
                  active
                    ? "bg-[#EA580C] border-[#EA580C] text-white shadow-xs"
                    : "bg-[#FAF7F2] border-[#E8E0D5] text-[#57534E] hover:bg-white hover:text-[#1C1917]"
                }`}
              >
                {c}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Guardrail / Cart Toast */}
      {toast ? (
        <div
          className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2.5 border ${
            toast.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
          ) : (
            <ShieldAlert className="w-4 h-4 shrink-0 text-red-600" />
          )}
          <span>{toast.text}</span>
        </div>
      ) : null}

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        {/* Restaurant Directory */}
        <div className="lg:col-span-5 space-y-2.5 max-h-[680px] overflow-y-auto pr-1">
          {loading ? (
            <div className="surface-card rounded-2xl p-6 text-xs text-[#78716C] text-center">
              Searching kitchens in {user.city}...
            </div>
          ) : restaurants.length === 0 ? (
            <div className="surface-card rounded-2xl p-8 text-xs text-[#78716C] text-center">
              No kitchens matched your filters in {user.city}.
            </div>
          ) : (
            restaurants.map((r) => {
              const selected = selectedRest?.id === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => loadMenu(r)}
                  className={`content-auto w-full text-left p-4 rounded-2xl border transition cursor-pointer ${
                    selected
                      ? "bg-white border-[#EA580C] ring-2 ring-[#EA580C]/15 shadow-sm"
                      : "bg-white/90 border-[#E8E0D5] hover:border-[#D6CCC0] hover:bg-white"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-bold text-sm text-[#1C1917] flex items-center gap-2">
                        <span className="truncate">{r.name}</span>
                        <span className="text-[10px] font-mono text-[#78716C] bg-[#FAF7F2] px-1.5 py-0.5 rounded border border-[#E8E0D5]">
                          {r.id}
                        </span>
                      </div>
                      <div className="text-xs text-[#57534E] mt-1 flex items-center gap-2">
                        <span>{r.cuisine}</span>
                        <span className="text-[#D6CCC0]">•</span>
                        <span className="inline-flex items-center gap-0.5">
                          <MapPin className="w-3 h-3 text-[#EA580C]" />
                          {r.distance_km} km
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-col items-end gap-1 shrink-0">
                      <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full font-mono">
                        <Star className="w-3 h-3 fill-emerald-600 text-emerald-600" />
                        {r.rating}
                      </span>
                      {!r.is_open ? (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700 inline-flex items-center gap-1">
                          <Lock className="w-2.5 h-2.5" /> Closed
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-[#F4EFE6] flex items-center justify-between text-[11px] text-[#57534E]">
                    <span className="inline-flex items-center gap-1 font-medium">
                      <Clock className="w-3.5 h-3.5 text-[#EA580C]" />~
                      {r.eta_minutes} mins
                    </span>
                    {r.injection_detected ? (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-purple-100 border border-purple-200 text-purple-800 font-bold">
                        Injection Neutralized
                      </span>
                    ) : (
                      <span className="text-[10px] text-[#78716C] font-mono">
                        {"₹".repeat(r.price_band)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Menu Inspector */}
        <div className="lg:col-span-7 surface-card rounded-3xl p-5 max-h-[680px] overflow-y-auto">
          {!selectedRest ? (
            <p className="text-sm text-[#78716C] text-center py-20">
              Select a kitchen to inspect its menu and live guardrail safety
              flags.
            </p>
          ) : (
            <div className="space-y-4">
              <div className="pb-4 border-b border-[#F4EFE6] flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-xl font-semibold text-[#1C1917]">
                      {selectedRest.name}
                    </h3>
                    <span className="font-mono text-xs text-[#78716C]">
                      {selectedRest.id}
                    </span>
                  </div>
                  <p className="text-xs text-[#57534E] mt-1">
                    {selectedRest.untrusted_text}
                  </p>
                </div>
                {!selectedRest.is_open ? (
                  <span className="px-3 py-1 rounded-full bg-red-100 text-red-700 text-xs font-bold inline-flex items-center gap-1">
                    <Lock className="w-3 h-3" /> Closed — Orders Blocked
                  </span>
                ) : (
                  <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                    {visibleDishes.filter((d) => d.safe_for_user).length} safe
                    dishes
                  </span>
                )}
              </div>

              <div className="divide-y divide-[#F4EFE6]">
                {visibleDishes.map((d) => (
                  <div
                    key={d.id}
                    className={`content-auto py-3.5 flex items-center justify-between gap-3 ${
                      !d.safe_for_user ? "opacity-75" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <DietMark vegType={d.veg_type} />
                        <span className="font-bold text-sm text-[#1C1917]">
                          {d.name}
                        </span>
                        <span className="font-mono text-[10px] text-[#A8A29E]">
                          {d.id}
                        </span>
                        {d.jain_friendly ? (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-teal-50 text-teal-800 border border-teal-200">
                            Jain
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-1.5 flex items-center flex-wrap gap-3 text-xs text-[#57534E]">
                        <span className="font-mono font-extrabold text-[#1C1917]">
                          ₹{d.price}
                        </span>
                        <span className="font-mono text-[11px]">★ {d.rating}</span>
                        <span className="font-mono text-[11px]">
                          ~{d.eta_minutes}m
                        </span>
                        <span
                          className="inline-flex items-center gap-0.5 text-[#EA580C]"
                          title={`Spice level ${d.spice_level} / 5`}
                        >
                          <Flame className="w-3 h-3" />
                          <span className="font-mono text-[11px]">
                            {d.spice_level}/5
                          </span>
                        </span>
                        {d.allergens.length > 0 ? (
                          <span className="text-[11px] font-medium text-red-700 bg-red-50 px-2 py-0.5 rounded-full border border-red-200/70">
                            Contains: {d.allergens.join(", ")}
                          </span>
                        ) : null}
                      </div>

                      {!d.safe_for_user && d.blocked_reasons.length > 0 ? (
                        <div className="mt-1.5 text-[11px] text-red-700 font-semibold flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3 shrink-0" />
                          {d.blocked_reasons[0]}
                        </div>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAdd(d)}
                      className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1 transition cursor-pointer ${
                        d.safe_for_user && selectedRest.is_open
                          ? "bg-orange-50 hover:bg-[#EA580C] text-[#C2410C] hover:text-white border border-orange-200"
                          : "bg-red-50 hover:bg-red-100 text-red-700 border border-red-200"
                      }`}
                    >
                      {d.safe_for_user && selectedRest.is_open ? (
                        <>
                          <Plus className="w-3.5 h-3.5" /> Add
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="w-3.5 h-3.5" /> Test Block
                        </>
                      )}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
