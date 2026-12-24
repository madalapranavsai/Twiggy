"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { EyeOff, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";
import {
  ALLERGENS,
  type DietType,
  type Dish,
  type GroupSession,
} from "@/lib/types";
import { BrandMark } from "@/components/BrandMark";
import { DietMark } from "@/components/DietMark";
import { DIETS, formatInr, spiceMeta } from "@/lib/foodImages";
import {
  ToastStack,
  type ToastItem,
  type ToastTone,
} from "@/components/ToastStack";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code || "").toUpperCase();

  const [session, setSession] = useState<GroupSession | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [loading, setLoading] = useState(true);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [name, setName] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const notify = useCallback((message: string, tone: ToastTone = "default") => {
    const id = `gt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const allergensKey = allergens.join(",");

  useEffect(() => {
    if (!code) return;
    let active = true;
    setLoading(true);

    apiFetch<GroupSession>(`/api/groups/${encodeURIComponent(code)}`)
      .then(async (gs) => {
        if (!active) return;
        setSession(gs);
        setNotFound(false);
        const menu = await apiFetch<{ dishes: Dish[] }>(
          `/api/groups/${encodeURIComponent(
            code
          )}/menu?diet=${diet}&allergens=${encodeURIComponent(allergensKey)}`
        );
        if (active) setDishes(menu.dishes);
      })
      .catch(() => {
        if (active) {
          setSession(null);
          setNotFound(true);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code, diet, allergensKey]);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  async function handleAdd(dish: Dish) {
    if (!name.trim()) {
      notify("Enter your name before adding dishes.", "warn");
      return;
    }
    setAddingId(dish.id);
    try {
      const updated = await apiFetch<GroupSession>(
        `/api/groups/${encodeURIComponent(code)}/items`,
        {
          method: "POST",
          body: {
            participant_name: name.trim(),
            participant_diet: diet,
            participant_allergens: allergens,
            dish_id: dish.id,
            quantity: 1,
          },
        }
      );
      setSession(updated);
      notify(`Added ${dish.name} for ${name.trim()}`, "ok");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Blocked by safety guardrail",
        "err"
      );
    } finally {
      setAddingId(null);
    }
  }

  if (notFound) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#E8E0D5] shadow-card p-8 text-center space-y-4">
          <div className="flex justify-center">
            <BrandMark size={40} />
          </div>
          <h1 className="font-display text-2xl font-semibold text-[#1C1917]">
            This group link has expired
          </h1>
          <p className="text-sm text-[#57534E]">
            Group order links remain active for 6 hours. Ask your host for a new
            link or start your own order.
          </p>
          <div className="pt-2">
            <Link
              href="/"
              className="inline-flex items-center justify-center w-full py-2.5 rounded-xl btn-primary font-semibold text-sm"
            >
              Back to Twiggy Genie
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen pb-12">
      <header className="bg-white border-b border-[#E8E0D5] px-4 sm:px-6 h-14 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark size={28} />
          <span className="font-display font-bold text-base text-[#1C1917]">
            Twiggy Genie
          </span>
          <span
            className="text-xs font-mono text-[#78716C] hidden sm:inline truncate"
            title={code}
          >
            /group/{code.slice(0, 10)}
            {code.length > 10 ? "…" : ""}
          </span>
        </div>
        <Link
          href="/"
          className="px-3 py-1.5 rounded-lg bg-[#161412] hover:bg-stone-800 text-white text-xs font-semibold shrink-0 transition"
        >
          ← Back to Twiggy Genie
        </Link>
      </header>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-6 space-y-5">
        {loading && !session ? (
          <div className="bg-white rounded-2xl border border-[#E8E0D5] p-12 text-center text-sm text-[#57534E] flex items-center justify-center gap-2 shadow-card">
            <Loader2 className="w-4 h-4 animate-spin text-[#EA580C]" />
            Loading group order...
          </div>
        ) : session ? (
          <>
            {/* Session Summary Header */}
            <div className="bg-white rounded-2xl border border-[#E8E0D5] p-5 shadow-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold ${
                      session.status === "OPEN"
                        ? "bg-emerald-50 text-[#059669]"
                        : "bg-stone-200 text-[#57534E]"
                    }`}
                  >
                    {session.status}
                  </span>
                  <span className="text-xs text-[#57534E]">{session.city}</span>
                </div>
                <h1 className="font-display text-2xl font-semibold text-[#1C1917] mt-1">
                  {session.title}
                </h1>
                <p className="text-sm text-[#57534E]">
                  Ordering from <strong>{session.restaurant_name}</strong>
                </p>
              </div>
              <div className="sm:text-right">
                <div className="text-xs text-[#57534E]">Group Subtotal</div>
                <div className="font-mono text-2xl font-bold text-[#1C1917] tabular-nums">
                  {formatInr(session.subtotal)}
                </div>
              </div>
            </div>

            {/* Private Safety Filter Card */}
            <div className="bg-white rounded-2xl border border-[#E8E0D5] p-4 space-y-3 shadow-card">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#1C1917]">
                  Your Private Safety Filter
                </span>
                <span className="text-[11px] text-[#059669] flex items-center gap-1 font-medium">
                  <EyeOff className="w-3.5 h-3.5" />
                  Allergens stay private
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your Name (e.g. Priya)"
                  className="px-3.5 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                />
                <select
                  value={diet}
                  onChange={(e) => setDiet(e.target.value as DietType)}
                  aria-label="Your diet"
                  className="px-3.5 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                >
                  {DIETS.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {ALLERGENS.map((al) => {
                  const act = allergens.includes(al.id);
                  return (
                    <button
                      key={al.id}
                      type="button"
                      onClick={() => toggleAllergen(al.id)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                        act
                          ? "bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]"
                          : "bg-[#F4EFE6] border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
                      }`}
                    >
                      {act ? "✕ " : "+ "}
                      {al.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Menu + Group Basket */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div className="lg:col-span-7 bg-white rounded-2xl border border-[#E8E0D5] overflow-hidden shadow-card">
                <div className="px-4 py-3 bg-[#FAF7F2] border-b border-[#E8E0D5] font-display font-semibold text-sm text-[#1C1917]">
                  Menu · Filtered for {name.trim() || "You"} ({dishes.length})
                </div>

                {dishes.map((dd) => {
                  const blocked = !dd.safe_for_user;
                  const spice = spiceMeta(dd.spice_level);
                  return (
                    <div
                      key={dd.id}
                      className={`content-auto p-4 border-b border-[#E8E0D5] last:border-0 flex items-start justify-between gap-3 ${
                        blocked ? "opacity-65 bg-red-50/25" : ""
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <DietMark vegType={dd.veg_type} size="sm" />
                          <span className="font-semibold text-sm text-[#1C1917]">
                            {dd.name}
                          </span>
                          {dd.jain_friendly ? (
                            <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-[#059669] text-[10px] font-bold">
                              Jain
                            </span>
                          ) : null}
                        </div>

                        <div className="flex flex-wrap items-center gap-2.5 mt-1.5">
                          <span className="font-mono text-sm font-bold text-[#1C1917] tabular-nums">
                            {formatInr(dd.price)}
                          </span>
                          <span
                            className={`text-[11px] font-medium ${spice.textColor}`}
                          >
                            {spice.label}
                          </span>
                          {dd.allergens.map((a) => (
                            <span
                              key={a}
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                                allergens.includes(a)
                                  ? "bg-[#DC2626] text-white"
                                  : "bg-[#F4EFE6] text-[#57534E]"
                              }`}
                            >
                              {a.replace("_", " ")}
                            </span>
                          ))}
                        </div>

                        {blocked && dd.blocked_reasons.length > 0 ? (
                          <div className="mt-1.5 text-xs text-[#DC2626] font-medium">
                            {dd.blocked_reasons[0]}
                          </div>
                        ) : null}
                      </div>

                      <button
                        type="button"
                        disabled={
                          blocked ||
                          session.status !== "OPEN" ||
                          addingId === dd.id
                        }
                        onClick={() => handleAdd(dd)}
                        className="shrink-0 px-3.5 py-1.5 rounded-lg border border-[#EA580C] text-[#C2410C] hover:bg-[#EA580C] hover:text-white text-xs font-bold disabled:opacity-40 disabled:border-[#E8E0D5] disabled:text-[#78716C] transition cursor-pointer"
                      >
                        {addingId === dd.id ? "..." : "ADD +"}
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="lg:col-span-5 bg-white rounded-2xl border border-[#E8E0D5] p-5 shadow-card h-fit">
                <div className="flex items-center justify-between pb-3 border-b border-[#E8E0D5]">
                  <h2 className="font-display font-semibold text-base text-[#1C1917]">
                    Group Basket
                  </h2>
                  <span className="font-mono text-xs text-[#57534E]">
                    {session.items.length}{" "}
                    {session.items.length === 1 ? "item" : "items"}
                  </span>
                </div>

                <div className="mt-2">
                  {session.items.length === 0 ? (
                    <div className="py-8 text-center text-xs text-[#57534E]">
                      No dishes added yet — be the first to pick!
                    </div>
                  ) : (
                    session.items.map((p) => (
                      <div
                        key={p.id}
                        className="py-2.5 border-b border-[#E8E0D5] last:border-0 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-full bg-[#F4EFE6] text-[#1C1917] text-[11px] font-bold flex items-center justify-center shrink-0">
                            {getInitials(p.participant_name)}
                          </span>
                          <div className="min-w-0">
                            <div className="text-xs font-semibold text-[#1C1917] truncate">
                              {p.participant_name}
                            </div>
                            <div className="text-xs text-[#57534E] truncate">
                              {p.quantity} × {p.dish_name}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-xs font-semibold tabular-nums text-[#1C1917] shrink-0">
                          {formatInr(p.line_total)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </>
        ) : null}
      </div>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
