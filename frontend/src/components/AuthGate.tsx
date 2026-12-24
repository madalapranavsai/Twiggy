"use client";

import { useState } from "react";
import {
  Sparkles,
  ShieldCheck,
  Utensils,
  ArrowRight,
  Terminal,
  CheckCircle2,
  ShieldAlert,
  Zap,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ALLERGENS, CITIES, type DietType, type UserProfile } from "@/lib/types";

interface AuthGateProps {
  onAuthenticated: (token: string, mcpToken: string, user: UserProfile) => void;
}

const DIET_CARDS: Array<{ id: DietType; label: string; desc: string; dot: string }> = [
  { id: "veg", label: "Pure Veg", desc: "Strict vegetarian", dot: "bg-emerald-600" },
  { id: "jain", label: "Jain", desc: "No onion/garlic", dot: "bg-teal-600" },
  { id: "eggetarian", label: "Eggetarian", desc: "Veg + egg", dot: "bg-amber-500" },
  { id: "nonveg", label: "Non-Veg", desc: "All cuisines", dot: "bg-red-600" },
];

export function AuthGate({ onAuthenticated }: AuthGateProps) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("demo@twiggy.in");
  const [password, setPassword] = useState("twiggy123");
  const [name, setName] = useState("Aarav Sharma");
  const [city, setCity] = useState<string>("Bengaluru");
  const [diet, setDiet] = useState<DietType>("veg");
  const [allergens, setAllergens] = useState<string[]>(["peanut"]);
  const [budget, setBudget] = useState<number>(500);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const endpoint = mode === "login" ? "/api/auth/login" : "/api/auth/signup";
      const body =
        mode === "login"
          ? { email, password }
          : {
              email,
              password,
              name,
              city,
              diet,
              allergens,
              default_budget: budget,
            };
      const res = await apiFetch<{
        token: string;
        mcp_token: string;
        user: UserProfile;
      }>(endpoint, { method: "POST", body });
      onAuthenticated(res.token, res.mcp_token || res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  async function handleDemoLogin() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{
        token: string;
        mcp_token: string;
        user: UserProfile;
      }>("/api/auth/login", {
        method: "POST",
        body: { email: "demo@twiggy.in", password: "twiggy123" },
      });
      onAuthenticated(res.token, res.mcp_token || res.token, res.user);
    } catch {
      setMode("signup");
      setEmail("");
      setPassword("");
      setError(
        "Demo login is disabled in production. Create a fresh account below in 10 seconds!"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-5xl grid lg:grid-cols-12 rounded-[28px] overflow-hidden border border-[#E8E0D5] bg-white shadow-[0_24px_80px_-24px_rgba(28,25,23,0.18)]">
        {/* Left Editorial Brand & Live MCP Showcase */}
        <div className="lg:col-span-5 bg-[#161412] text-[#FAF7F2] p-8 sm:p-10 flex flex-col justify-between relative overflow-hidden">
          {/* Warm saffron ambient radial */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-80 h-80 rounded-full bg-orange-500/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 w-72 h-72 rounded-full bg-amber-500/10 blur-3xl"
          />

          <div className="relative z-10">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/10 border border-white/10 text-[11px] font-semibold tracking-wide text-orange-200">
              <Sparkles className="w-3.5 h-3.5 text-[#FC8019]" />
              Streamable HTTP MCP · Gemini 2.5 Flash
            </div>

            <div className="mt-6 flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FC8019] to-[#EA580C] flex items-center justify-center shadow-lg shadow-orange-950/50">
                <Utensils className="w-5 h-5 text-white" />
              </div>
              <div>
                <h1 className="font-display text-3xl font-semibold tracking-tight leading-none text-white">
                  Twiggy Genie
                </h1>
                <p className="text-xs text-stone-400 mt-1">
                  AI Culinary Concierge for India
                </p>
              </div>
            </div>

            <p className="mt-5 text-sm text-stone-300 leading-relaxed">
              Order food in English, Hinglish, or voice — or connect{" "}
              <span className="text-white font-semibold">Claude Desktop</span> &amp;{" "}
              <span className="text-white font-semibold">Cursor</span> directly to{" "}
              <code className="font-mono text-xs text-orange-300 bg-white/10 px-1.5 py-0.5 rounded">
                /mcp
              </code>
              .
            </p>

            {/* Live MCP Guardrail Preview Terminal */}
            <div className="mt-6 rounded-2xl bg-black/45 border border-white/10 p-4 font-mono text-[11px] space-y-2.5">
              <div className="flex items-center justify-between text-stone-400 pb-2 border-b border-white/10">
                <span className="flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-[#FC8019]" />
                  Code-Level Guardrails
                </span>
                <span className="text-[10px] text-emerald-400">ACTIVE</span>
              </div>
              <div className="flex items-start gap-2 text-red-300">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
                <div>
                  <span className="text-stone-400">add_to_cart(D0002) → </span>
                  <span className="text-red-300 font-semibold">DIET_VIOLATION</span>
                </div>
              </div>
              <div className="flex items-start gap-2 text-emerald-300">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <span className="text-stone-400">preview_order() → </span>
                  <span className="text-emerald-300 font-semibold">CONF-9F4A12</span>
                </div>
              </div>
              <div className="text-[10px] text-stone-400 pt-1">
                Allergens · Diet · Closed Kitchens · ₹2,000 Gate · Injection Shield
              </div>
            </div>
          </div>

          <div className="relative z-10 mt-8 pt-6 border-t border-white/10">
            <div className="flex flex-wrap gap-1.5">
              {CITIES.map((c) => (
                <span
                  key={c}
                  className="px-2.5 py-1 rounded-full bg-white/8 text-[11px] text-stone-300 border border-white/8"
                >
                  {c}
                </span>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-stone-400">
              120 curated kitchens · 3,000 dishes · Live delivery simulator
            </p>
          </div>
        </div>

        {/* Right Auth Panel */}
        <div className="lg:col-span-7 p-7 sm:p-10 flex flex-col justify-center">
          {/* Instant Demo Banner */}
          <div className="mb-6 p-3.5 rounded-2xl bg-gradient-to-r from-orange-50 via-amber-50/70 to-orange-50/40 border border-orange-200/80 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-white border border-orange-200 flex items-center justify-center text-[#EA580C]">
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-[#1C1917]">
                  Try Demo Profile Instantly
                </div>
                <div className="text-[11px] text-[#57534E]">
                  Bengaluru · Pure Veg · Peanut Allergy · ₹500 budget
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={loading}
              className="px-3.5 py-2 rounded-xl bg-[#161412] hover:bg-stone-800 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition disabled:opacity-50 cursor-pointer"
            >
              1-Click Demo <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="flex items-center justify-between mb-5">
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#1C1917]">
                {mode === "login" ? "Welcome back" : "Create your taste profile"}
              </h2>
              <p className="text-xs text-[#57534E] mt-0.5">
                {mode === "login"
                  ? "Sign in to access your cart, MCP token & past orders."
                  : "Your diet & allergens are enforced in code on every tool call."}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-[#F4EFE6] p-1 border border-[#E8E0D5]">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === "login"
                    ? "bg-white text-[#1C1917] shadow-xs"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => setMode("signup")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                  mode === "signup"
                    ? "bg-white text-[#1C1917] shadow-xs"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                Sign up
              </button>
            </div>
          </div>

          {error ? (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {error}
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" ? (
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C] transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C] transition"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#44403C] mb-1">
                  Email
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C] transition"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#44403C] mb-1">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C] transition"
                />
              </div>
            </div>

            {mode === "signup" ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1.5">
                    Dietary Preference
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {DIET_CARDS.map((card) => {
                      const active = diet === card.id;
                      return (
                        <button
                          key={card.id}
                          type="button"
                          onClick={() => setDiet(card.id)}
                          className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                            active
                              ? "bg-orange-50/90 border-[#EA580C] ring-1 ring-[#EA580C]/30"
                              : "bg-[#FAF7F2] border-[#E8E0D5] hover:bg-white"
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span className={`w-2 h-2 rounded-full ${card.dot}`} />
                            <span className="text-xs font-bold text-[#1C1917]">
                              {card.label}
                            </span>
                          </div>
                          <div className="text-[10px] text-[#57534E] mt-0.5">
                            {card.desc}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid sm:grid-cols-3 gap-3 items-start">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-[#44403C] mb-1.5">
                      Allergens (hard-blocked in code)
                    </label>
                    <div className="flex flex-wrap gap-1.5">
                      {ALLERGENS.map((al) => {
                        const active = allergens.includes(al.id);
                        return (
                          <button
                            key={al.id}
                            type="button"
                            onClick={() => toggleAllergen(al.id)}
                            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition cursor-pointer ${
                              active
                                ? "bg-red-50 border-red-300 text-red-700"
                                : "bg-[#FAF7F2] border-[#E8E0D5] text-[#57534E] hover:bg-white"
                            }`}
                          >
                            {active ? "✕ " : "+ "}
                            {al.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#44403C] mb-1">
                      Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={10000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                    />
                  </div>
                </div>
              </>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#FC8019] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 transition disabled:opacity-50 cursor-pointer"
            >
              {loading
                ? "Signing in..."
                : mode === "login"
                ? "Enter Twiggy Genie"
                : "Create Safe Profile & Continue"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          <div className="mt-5 pt-4 border-t border-[#F4EFE6] flex items-center justify-between text-[11px] text-[#78716C]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
              Per-user isolated carts &amp; Argon2 auth
            </span>
            <span className="font-mono text-[10px]">Streamable HTTP /mcp</span>
          </div>
        </div>
      </div>
    </div>
  );
}
