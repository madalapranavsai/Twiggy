"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Users, Plus, ShieldAlert, CheckCircle2, ArrowLeft } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ALLERGENS, type DietType, type Dish, type GroupSession } from "@/lib/types";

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
    <div className="min-h-screen bg-slate-50 p-4 sm:p-8">
      <div className="max-w-4xl mx-auto space-y-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="text-xs font-semibold text-slate-500 hover:text-orange-600 flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Twiggy Genie
          </Link>
          <span className="font-mono text-xs font-bold px-2.5 py-1 rounded-full bg-orange-100 text-orange-700">
            Group Code: {code}
          </span>
        </div>

        {!session ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-500">
            Loading group order...
          </div>
        ) : (
          <>
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h1 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
                    <Users className="w-5 h-5 text-[#fc8019]" /> {session.title}
                  </h1>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ordering from <strong>{session.restaurant_name}</strong> (
                    {session.city}) · Status: {session.status}
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-xs text-slate-400">Group Subtotal</div>
                  <div className="text-lg font-extrabold text-slate-900">
                    ₹{session.subtotal}
                  </div>
                </div>
              </div>

              {/* Participant Safety Profile */}
              <div className="grid sm:grid-cols-3 gap-3 pt-3 border-t border-slate-100">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Your Name
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Priya"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Your Diet
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  >
                    <option value="veg">Veg</option>
                    <option value="jain">Jain</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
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
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            active
                              ? "bg-red-50 border-red-300 text-red-700"
                              : "bg-slate-50 border-slate-200 text-slate-600"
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

            {feedback && (
              <div
                className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 ${
                  feedback.type === "ok"
                    ? "bg-emerald-50 border border-emerald-200 text-emerald-700"
                    : "bg-red-50 border border-red-200 text-red-700"
                }`}
              >
                {feedback.type === "ok" ? (
                  <CheckCircle2 className="w-4 h-4" />
                ) : (
                  <ShieldAlert className="w-4 h-4" />
                )}
                {feedback.text}
              </div>
            )}

            <div className="grid md:grid-cols-12 gap-5">
              {/* Menu */}
              <div className="md:col-span-7 bg-white rounded-2xl border border-slate-200 p-4 space-y-2 max-h-[520px] overflow-y-auto">
                <h2 className="font-bold text-sm text-slate-900 pb-2 border-b border-slate-100">
                  Menu ({dishes.length} dishes)
                </h2>
                {dishes.map((d) => (
                  <div
                    key={d.id}
                    className={`py-2.5 border-b border-slate-50 flex items-center justify-between gap-2 ${
                      !d.safe_for_user ? "opacity-60" : ""
                    }`}
                  >
                    <div>
                      <div className="font-semibold text-sm text-slate-800">
                        {d.name}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          (₹{d.price})
                        </span>
                      </div>
                      {!d.safe_for_user && (
                        <div className="text-[11px] text-red-600">
                          {d.blocked_reasons[0]}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={session.status !== "OPEN"}
                      onClick={() => handleAdd(d)}
                      className="px-3 py-1.5 rounded-lg bg-orange-50 hover:bg-[#fc8019] text-orange-700 hover:text-white text-xs font-bold flex items-center gap-1 transition disabled:opacity-40"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add
                    </button>
                  </div>
                ))}
              </div>

              {/* Group Basket */}
              <div className="md:col-span-5 bg-white rounded-2xl border border-slate-200 p-4 space-y-3 h-fit">
                <h2 className="font-bold text-sm text-slate-900 pb-2 border-b border-slate-100">
                  Group Basket ({session.items.length} items)
                </h2>
                {session.items.length === 0 ? (
                  <p className="text-xs text-slate-400 py-6 text-center">
                    No dishes added yet. Be the first!
                  </p>
                ) : (
                  <div className="space-y-2">
                    {session.items.map((it) => (
                      <div
                        key={it.id}
                        className="p-2.5 rounded-xl bg-slate-50 text-xs flex items-center justify-between"
                      >
                        <div>
                          <div className="font-bold text-slate-800">
                            {it.participant_name}
                          </div>
                          <div className="text-slate-600">
                            {it.quantity}× {it.dish_name}
                          </div>
                        </div>
                        <span className="font-bold text-slate-900">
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
