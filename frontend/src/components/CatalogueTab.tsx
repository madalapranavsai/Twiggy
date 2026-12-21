"use client";

import { useEffect, useState } from "react";
import {
  Search,
  Star,
  Clock,
  ShieldAlert,
  Plus,
  Flame,
  Lock,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import type { Cart, Dish, RestaurantSummary, UserProfile } from "@/lib/types";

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
      if (res.restaurants.length > 0 && !selectedRest) {
        loadMenu(res.restaurants[0]);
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
      setToast({ type: "ok", text: `Added ${dish.name} to cart!` });
    } catch (err) {
      setToast({
        type: "err",
        text: err instanceof Error ? err.message : "Blocked by guardrail",
      });
    }
  }

  useEffect(() => {
    fetchRestaurants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.city, user.diet, user.allergens.join(","), cuisine]);

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && fetchRestaurants()}
            placeholder={`Search dishes or restaurants in ${user.city}...`}
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400"
          />
        </div>
        <select
          value={cuisine}
          onChange={(e) => setCuisine(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-200 rounded-xl"
        >
          {CUISINES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          placeholder="Max ₹"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          className="w-24 px-3 py-2 text-sm border border-slate-200 rounded-xl"
        />
        <button
          type="button"
          onClick={fetchRestaurants}
          className="px-4 py-2 rounded-xl bg-[#fc8019] hover:bg-orange-600 text-white text-sm font-semibold transition"
        >
          Filter
        </button>
      </div>

      {toast && (
        <div
          className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
            toast.type === "ok"
              ? "bg-emerald-50 border border-emerald-200 text-emerald-700"
              : "bg-red-50 border border-red-200 text-red-700"
          }`}
        >
          {toast.type === "err" && <ShieldAlert className="w-4 h-4 shrink-0" />}
          {toast.text}
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-4">
        {/* Restaurant List */}
        <div className="lg:col-span-5 space-y-2.5 max-h-[650px] overflow-y-auto pr-1">
          {loading && (
            <p className="text-xs text-slate-400 p-4">Loading restaurants...</p>
          )}
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => loadMenu(r)}
              className={`w-full text-left p-3.5 rounded-2xl border transition ${
                selectedRest?.id === r.id
                  ? "bg-orange-50/70 border-orange-300 shadow-xs"
                  : "bg-white border-slate-200 hover:border-orange-200"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                    {r.name}
                    <span className="text-[10px] font-mono text-slate-400">
                      {r.id}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {r.cuisine} · {r.distance_km} km
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className="inline-flex items-center gap-0.5 text-xs font-bold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded">
                    <Star className="w-3 h-3 fill-emerald-600" /> {r.rating}
                  </span>
                  {!r.is_open && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700 flex items-center gap-0.5">
                      <Lock className="w-2.5 h-2.5" /> Closed
                    </span>
                  )}
                </div>
              </div>
              <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                <span className="flex items-center gap-1">
                  <Clock className="w-3 h-3 text-orange-500" /> ~{r.eta_minutes}{" "}
                  mins
                </span>
                {r.injection_detected && (
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 font-semibold">
                    Injection Stripped
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>

        {/* Menu Drawer */}
        <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 max-h-[650px] overflow-y-auto">
          {!selectedRest ? (
            <p className="text-sm text-slate-400 text-center py-16">
              Select a restaurant to view its menu & guardrail safety badges.
            </p>
          ) : (
            <div className="space-y-3">
              <div className="pb-3 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-base text-slate-900">
                    {selectedRest.name}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedRest.untrusted_text}
                  </p>
                </div>
                {!selectedRest.is_open && (
                  <span className="px-2.5 py-1 rounded-full bg-red-100 text-red-700 text-xs font-bold">
                    Closed — Orders Blocked
                  </span>
                )}
              </div>

              <div className="divide-y divide-slate-100">
                {dishes.map((d) => (
                  <div
                    key={d.id}
                    className={`py-3 flex items-center justify-between gap-3 ${
                      !d.safe_for_user ? "opacity-65" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                            d.veg_type === "veg"
                              ? "bg-emerald-100 text-emerald-700"
                              : d.veg_type === "egg"
                              ? "bg-amber-100 text-amber-700"
                              : "bg-red-100 text-red-700"
                          }`}
                        >
                          {d.veg_type}
                        </span>
                        <span className="font-semibold text-sm text-slate-900">
                          {d.name}
                        </span>
                        {d.jain_friendly && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200">
                            Jain
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex items-center gap-3 text-xs text-slate-500">
                        <span className="font-bold text-slate-800">
                          ₹{d.price}
                        </span>
                        <span>★ {d.rating}</span>
                        <span>~{d.eta_minutes}m</span>
                        <span className="flex items-center gap-0.5 text-orange-600">
                          <Flame className="w-3 h-3" /> {d.spice_level}/5
                        </span>
                        {d.allergens.length > 0 && (
                          <span className="text-red-600">
                            Allergens: {d.allergens.join(", ")}
                          </span>
                        )}
                      </div>
                      {!d.safe_for_user && d.blocked_reasons.length > 0 && (
                        <div className="mt-1 text-[11px] text-red-600 font-medium">
                          Blocked: {d.blocked_reasons[0]}
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleAdd(d)}
                      className={`shrink-0 px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1 transition ${
                        d.safe_for_user && selectedRest.is_open
                          ? "bg-orange-50 hover:bg-[#fc8019] text-orange-700 hover:text-white border border-orange-200"
                          : "bg-slate-100 text-slate-500 hover:bg-red-50 hover:text-red-600"
                      }`}
                      title={
                        !d.safe_for_user
                          ? "Click to test server-side guardrail block"
                          : "Add to cart"
                      }
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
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
