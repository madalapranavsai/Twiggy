"use client";

import { useState } from "react";
import {
  ShieldCheck,
  Terminal,
  MapPin,
  ArrowRight,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { ALLERGENS, CITIES, type DietType, type UserProfile } from "@/lib/types";
import { BrandMark } from "@/components/BrandMark";
import { DIETS, FOOD_IMAGES } from "@/lib/foodImages";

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
          ? { email: email.trim(), password }
          : {
              email: email.trim(),
              password,
              name: name.trim(),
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
        "Demo login is disabled in production. Create a fresh account below in 10 seconds."
      );
    } finally {
      setLoading(false);
    }
  }

  const isSignup = mode === "signup";

  return (
    <div className="min-h-screen flex items-center justify-center p-4 sm:p-6 lg:p-8">
      <div className="w-full max-w-5xl bg-white rounded-2xl shadow-elevated border border-[#E8E0D5] overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left Panel: Editorial Culinary Photography + Obsidian Scrim */}
        <div className="lg:col-span-5 bg-[#161412] text-white relative flex flex-col justify-between min-h-[320px] lg:min-h-[600px] overflow-hidden">
          <img
            src={FOOD_IMAGES.dosa}
            alt="Crispy Mysore Masala Dosa on banana leaf with filter coffee"
            className="absolute inset-0 w-full h-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-[#161412] via-[#161412]/80 to-[#161412]/45" />

          <div className="relative z-10 p-7 sm:p-8">
            <div className="flex items-center gap-2.5">
              <BrandMark size={36} />
              <div>
                <div className="font-display font-bold text-xl tracking-tight leading-none">
                  Twiggy Genie
                </div>
                <div className="text-[11px] font-mono text-stone-300 mt-0.5">
                  6 Indian Cities · 120 Kitchens
                </div>
              </div>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-semibold mt-8 leading-snug">
              Order from any AI assistant over MCP.
            </h1>
            <p className="text-sm text-stone-300 mt-2.5 leading-relaxed">
              Regional Indian kitchens paired with server-enforced allergen
              guardrails and transparent checkout.
            </p>
          </div>

          <div className="relative z-10 p-7 sm:p-8 space-y-4">
            <div className="rounded-xl bg-[#161412]/90 backdrop-blur border border-stone-700/80 p-3.5 font-mono text-[11px]">
              <div className="flex items-center justify-between text-stone-400 pb-2 border-b border-stone-800">
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                  POST /mcp
                </span>
                <span>118ms</span>
              </div>
              <div className="mt-2.5 space-y-1.5 text-stone-200">
                <div>
                  <span className="text-red-400 font-semibold">BLOCKED</span>{" "}
                  add_to_cart(&quot;Peanut Podi Idli&quot;) → ALLERGEN
                </div>
                <div>
                  <span className="text-emerald-400 font-semibold">
                    SAFE ALT
                  </span>{" "}
                  add_to_cart(&quot;Guntur Chilli Uttapam&quot;) · ₹215
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-stone-300">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#059669]" />
                Allergen Guardrails
              </span>
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5 text-[#FC8019]" />
                Streamable /mcp
              </span>
              <span className="flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-amber-400" />
                3,000 Dishes
              </span>
            </div>
          </div>
        </div>

        {/* Right Panel: Clean Sign In / Create Account */}
        <div className="lg:col-span-7 p-6 sm:p-9 flex flex-col justify-center">
          <div
            className="inline-flex p-1 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] self-start mb-6"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={!isSignup}
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                !isSignup
                  ? "bg-white text-[#1C1917] shadow-xs"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={isSignup}
              onClick={() => {
                setMode("signup");
                setError(null);
              }}
              className={`px-4 py-1.5 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                isSignup
                  ? "bg-white text-[#1C1917] shadow-xs"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              Create Account
            </button>
          </div>

          {error ? (
            <div className="mb-4 p-3 rounded-xl bg-[#FEF2F2] border border-red-200 text-red-800 text-sm flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#DC2626]" />
              <span>{error}</span>
            </div>
          ) : null}

          {!isSignup ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <h2 className="font-display text-2xl font-semibold text-[#1C1917]">
                  Sign in
                </h2>
                <p className="text-sm text-[#57534E] mt-0.5">
                  Access your saved address, dietary guardrails, and live cart.
                </p>
              </div>

              <div>
                <label
                  className="block text-xs font-semibold text-[#57534E] mb-1.5"
                  htmlFor="si-email"
                >
                  Email address
                </label>
                <input
                  id="si-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                />
              </div>

              <div>
                <label
                  className="block text-xs font-semibold text-[#57534E] mb-1.5"
                  htmlFor="si-pass"
                >
                  Password
                </label>
                <input
                  id="si-pass"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl btn-primary font-semibold text-sm flex items-center justify-center gap-2 min-h-[44px] disabled:opacity-50 cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <span>Continue</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="relative flex items-center py-1">
                <div className="flex-grow border-t border-[#E8E0D5]" />
                <span className="mx-3 text-xs text-[#78716C]">or</span>
                <div className="flex-grow border-t border-[#E8E0D5]" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleDemoLogin}
                className="w-full py-2.5 px-4 rounded-xl bg-[#F4EFE6] hover:bg-stone-200/70 border border-[#E8E0D5] text-[#1C1917] font-semibold text-sm min-h-[44px] transition disabled:opacity-50 cursor-pointer"
              >
                Continue with Demo Account (Aarav · Bengaluru)
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div>
                <h2 className="font-display text-xl font-semibold text-[#1C1917]">
                  Set up your dining profile
                </h2>
                <p className="text-xs text-[#57534E] mt-0.5">
                  Allergens and diet rules are enforced automatically on every
                  kitchen menu and AI order.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    className="block text-xs font-semibold text-[#57534E] mb-1"
                    htmlFor="su-name"
                  >
                    Full Name
                  </label>
                  <input
                    id="su-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm focus:bg-white transition"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold text-[#57534E] mb-1"
                    htmlFor="su-city"
                  >
                    City
                  </label>
                  <select
                    id="su-city"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm focus:bg-white transition"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label
                    className="block text-xs font-semibold text-[#57534E] mb-1"
                    htmlFor="su-email"
                  >
                    Email
                  </label>
                  <input
                    id="su-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm focus:bg-white transition"
                  />
                </div>
                <div>
                  <label
                    className="block text-xs font-semibold text-[#57534E] mb-1"
                    htmlFor="su-pass"
                  >
                    Password (min 6 chars)
                  </label>
                  <input
                    id="su-pass"
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm focus:bg-white transition"
                  />
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#57534E] mb-1.5">
                  Dietary Preference
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {DIETS.map((d) => {
                    const sel = diet === d.id;
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDiet(d.id)}
                        className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                          sel
                            ? "border-[#EA580C] bg-orange-50/70 ring-1 ring-[#EA580C]"
                            : "border-[#E8E0D5] bg-white hover:bg-[#F4EFE6]/50"
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold text-xs sm:text-sm text-[#1C1917]">
                          <span
                            className="w-2 h-2 rounded-full shrink-0"
                            style={{ backgroundColor: d.dot }}
                          />
                          <span>{d.label}</span>
                        </div>
                        <div className="text-[11px] text-[#57534E] mt-0.5">
                          {d.sub}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-[#57534E] mb-1.5">
                  Allergens to Block
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((al) => {
                    const active = allergens.includes(al.id);
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => toggleAllergen(al.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all min-h-[34px] cursor-pointer ${
                          active
                            ? "bg-[#FEF2F2] border-[#DC2626] text-[#DC2626]"
                            : "bg-[#F4EFE6] border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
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
                <div className="flex items-center justify-between mb-1">
                  <label
                    className="text-xs font-semibold text-[#57534E]"
                    htmlFor="su-budget"
                  >
                    Default Meal Budget (₹)
                  </label>
                  <div className="flex gap-1.5">
                    {[300, 500, 1000].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setBudget(preset)}
                        className="px-2 py-0.5 rounded text-xs font-mono border border-[#E8E0D5] bg-[#F4EFE6] hover:bg-stone-200 cursor-pointer"
                      >
                        ₹{preset.toLocaleString("en-IN")}
                      </button>
                    ))}
                  </div>
                </div>
                <input
                  id="su-budget"
                  type="number"
                  min={100}
                  max={10000}
                  step={50}
                  value={budget}
                  onChange={(e) => setBudget(Number(e.target.value) || 500)}
                  className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm font-mono tabular-nums focus:bg-white transition"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-xl btn-primary font-semibold text-sm min-h-[44px] disabled:opacity-50 cursor-pointer"
              >
                {loading
                  ? "Creating account..."
                  : "Create Account & Start Ordering"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
