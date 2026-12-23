"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  Users,
  Plus,
  ShieldAlert,
  CheckCircle2,
  ArrowLeft,
  Utensils,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ALLERGENS, type DietType, type Dish, type GroupSession } from "@/lib/types";
import { DietMark } from "@/components/DietMark";

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const code = String(params?.code || "").toUpperCase();

  const [session, setSession] = useState<GroupSession | null>(null);
  const [dishes, setDishes] = useState<Dish[]>([]);
  const [name, setName] = useState("");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(
    null
  );

  async function loadAll() {
    if (!code) return;
    const gs = await apiFetch<GroupSession>(`/api/groups/${code}`);
    setSession(gs);
    const menu = await apiFetch<{ dishes: Dish[] }>(
      `/api/groups/${code}/menu?diet=${diet}&allergens=${encodeURIComponent(
        allergens.join(",")
      )}`
    );
    setDishes(menu.dishes);
  }

  useEffect(() => {
    loadAll().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code, diet, allergens.join(",")]);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  async function handleAdd(dish: Dish) {
    if (!name.trim()) {
      setFeedback({ type: "err", text: "Please enter your name first." });
      return;
    }
    setFeedback(null);
    try {
      const updated = await apiFetch<GroupSession>(`/api/groups/${code}/items`, {
        method: "POST",
        body: {
          participant_name: name.trim(),
          participant_diet: diet,
          participant_allergens: allergens,
          dish_id: dish.id,
          quantity: 1,
        },
      });
      setSession(updated);
      setFeedback({
        type: "ok",
        text: `Added ${dish.name} for ${name.trim()}!`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof Error ? err.message : "Blocked by safety guardrail",
      });
    }
  }

  return (
    <div className="min-h-screen p-4 sm:p-8">
      <div className="max-w-5xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="text-xs font-bold text-[#57534E] hover:text-[#EA580C] inline-flex items-center gap-1.5"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Twiggy Genie
          </Link>
          <span className="font-mono text-xs font-bold px-3 py-1 rounded-full bg-[#161412] text-orange-300">
            GROUP · {code}
          </span>
        </div>

        {!session ? (
          <div className="surface-card rounded-3xl p-12 text-center text-sm text-[#78716C]">
            Loading group order...
          </div>
        ) : (
          <>
            <div className="surface-card rounded-3xl p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#FC8019] text-white flex items-center justify-center shadow-sm">
                    <Utensils className="w-5 h-5" />
                  </div>
                  <div>
                    <h1 className="font-display text-2xl font-semibold text-[#1C1917] flex items-center gap-2">
                      {session.title}
                    </h1>
                    <p className="text-xs text-[#57534E]">
                      Ordering from <strong>{session.restaurant_name}</strong> (
                      {session.city}) · Status:{" "}
                      <span className="font-mono font-semibold text-emerald-700">
                        {session.status}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="px-4 py-2.5 rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] text-right">
                  <div className="text-[11px] text-[#78716C] font-semibold">
                    Group Subtotal
                  </div>
                  <div className="font-mono text-xl font-extrabold text-[#1C1917]">
                    ₹{session.subtotal}
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3.5 pt-4 border-t border-[#F4EFE6]">
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Your Name
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Priya"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Your Diet Guardrail
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                  >
                    <option value="veg">Pure Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1.5">
                    Your Allergens
                  </label>
                  <div className="flex flex-wrap gap-1">
                    {ALLERGENS.map((al) => {
                      const active = allergens.includes(al.id);
                      return (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => toggleAllergen(al.id)}
                          className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border cursor-pointer ${
                            active
                              ? "bg-red-50 border-red-300 text-red-700"
                              : "bg-[#FAF7F2] border-[#E8E0D5] text-[#57534E]"
                          }`}
                        >
                          {al.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {feedback ? (
              <div
                className={`p-3.5 rounded-2xl text-xs font-semibold flex items-center gap-2 border ${
                  feedback.type === "ok"
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-red-50 border-red-200 text-red-800"
                }`}
              >
                {feedback.type === "ok" ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                ) : (
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                )}
                {feedback.text}
              </div>
            ) : null}

            <div className="grid md:grid-cols-12 gap-5">
              <div className="md:col-span-7 surface-card rounded-3xl p-5 space-y-2 max-h-[540px] overflow-y-auto">
                <h2 className="font-display font-semibold text-base text-[#1C1917] pb-3 border-b border-[#F4EFE6]">
                  Menu ({dishes.length} dishes)
                </h2>
                {dishes.map((d) => (
                  <div
                    key={d.id}
                    className={`content-auto py-3 border-b border-[#F4EFE6] flex items-center justify-between gap-2 ${
                      !d.safe_for_user ? "opacity-65" : ""
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <DietMark vegType={d.veg_type} size="xs" />
                        <span className="font-bold text-sm text-[#1C1917]">
                          {d.name}
                        </span>
                        <span className="font-mono text-xs text-[#57534E]">
                          ₹{d.price}
                        </span>
                      </div>
                      {!d.safe_for_user ? (
                        <div className="text-[11px] text-red-700 font-medium mt-0.5 pl-5">
                          {d.blocked_reasons[0]}
                        </div>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={session.status !== "OPEN"}
                      onClick={() => handleAdd(d)}
                      className="shrink-0 px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-[#EA580C] text-[#C2410C] hover:text-white border border-orange-200 text-xs font-bold inline-flex items-center gap-1 transition disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                ))}
              </div>

              <div className="md:col-span-5 surface-card rounded-3xl p-5 space-y-3 h-fit">
                <h2 className="font-display font-semibold text-base text-[#1C1917] pb-3 border-b border-[#F4EFE6] flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#EA580C]" />
                  Group Basket ({session.items.length})
                </h2>
                {session.items.length === 0 ? (
                  <p className="text-xs text-[#78716C] py-8 text-center">
                    No dishes added yet — be the first to pick!
                  </p>
                ) : (
                  <div className="space-y-2">
                    {session.items.map((it) => (
                      <div
                        key={it.id}
                        className="p-3 rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] text-xs flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-7 h-7 rounded-full bg-[#161412] text-orange-300 font-bold text-[11px] flex items-center justify-center shrink-0">
                            {it.participant_name.slice(0, 1).toUpperCase()}
                          </span>
                          <div className="min-w-0">
                            <div className="font-bold text-[#1C1917] truncate">
                              {it.participant_name}
                            </div>
                            <div className="text-[#57534E] truncate">
                              {it.quantity}× {it.dish_name}
                            </div>
                          </div>
                        </div>
                        <span className="font-mono font-bold text-[#1C1917] shrink-0">
                          ₹{it.line_total}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
