"use client";

import { useState } from "react";
import { Sparkles, ShieldCheck, Utensils, ArrowRight } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ALLERGENS, CITIES, type DietType, type UserProfile } from "@/lib/types";

interface AuthGateProps {
  onAuthenticated: (token: string, mcpToken: string, user: UserProfile) => void;
}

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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Demo login failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-orange-50 via-white to-amber-50 p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-5 bg-white rounded-3xl shadow-xl border border-orange-100 overflow-hidden">
        {/* Brand Panel */}
        <div className="md:col-span-2 bg-gradient-to-br from-[#fc8019] to-orange-600 text-white p-8 flex flex-col justify-between">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-xs font-semibold tracking-wide mb-6">
              <Sparkles className="w-3.5 h-3.5" /> MCP-Native Food Ordering
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight flex items-center gap-2">
              <Utensils className="w-7 h-7" /> Twiggy Genie
            </h1>
            <p className="mt-3 text-orange-50 text-sm leading-relaxed">
              Order food across 6 Indian cities in plain English, Hinglish, or
              voice — powered by the exact same Streamable HTTP MCP server used
              by Claude, Cursor & Gemini.
            </p>
          </div>

          <div className="space-y-3 mt-8 text-xs text-orange-50">
            <div className="flex items-start gap-2.5 bg-white/10 p-3 rounded-xl">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                <strong>Code-level Guardrails:</strong> Hard blocks allergens,
                diet violations, closed kitchens & prompt injections.
              </span>
            </div>
            <p className="opacity-80">
              120 restaurants · 3,000 dishes · 6 cities
            </p>
          </div>
        </div>

        {/* Form Panel */}
        <div className="md:col-span-3 p-8">
          <div className="flex items-center justify-between mb-6">
            <div className="inline-flex rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition ${
                  mode === "login"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Log in
              </button>
              <button
                type="button"
                onClick={() => setMode("signup")}
                className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition ${
                  mode === "signup"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                Sign up
              </button>
            </div>

            <button
              type="button"
              onClick={handleDemoLogin}
              disabled={loading}
              className="text-xs font-semibold text-orange-600 hover:text-orange-700 bg-orange-50 hover:bg-orange-100 px-3 py-1.5 rounded-lg transition"
            >
              1-Click Demo Login →
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Email
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Password
              </label>
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400"
              />
            </div>

            {mode === "signup" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Diet Preference
                    </label>
                    <select
                      value={diet}
                      onChange={(e) => setDiet(e.target.value as DietType)}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400"
                    >
                      <option value="veg">Pure Veg</option>
                      <option value="jain">Jain</option>
                      <option value="eggetarian">Eggetarian</option>
                      <option value="nonveg">Non-Veg</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Default Budget (₹)
                    </label>
                    <input
                      type="number"
                      min={100}
                      max={10000}
                      value={budget}
                      onChange={(e) => setBudget(Number(e.target.value))}
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1.5">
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
                          className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                            active
                              ? "bg-red-50 border-red-300 text-red-700"
                              : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {active ? "✕ " : "+ "}
                          {al.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 py-2.5 px-4 rounded-xl bg-[#fc8019] hover:bg-orange-600 text-white font-semibold text-sm flex items-center justify-center gap-2 shadow-sm transition disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : mode === "login"
                ? "Continue to Genie"
                : "Create Safe Profile & Start"}
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>

          {mode === "login" && (
            <p className="mt-4 text-xs text-slate-400 text-center">
              Seeded demo account: <code className="text-slate-600">demo@twiggy.in</code> /{" "}
              <code className="text-slate-600">twiggy123</code> (Bengaluru, Veg, Peanut allergy)
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
