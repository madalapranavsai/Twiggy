"use client";

import { useState } from "react";
import { X, Copy, Check, KeyRound, ShieldCheck, Save } from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import { ALLERGENS, CITIES, type DietType, type UserProfile } from "@/lib/types";

interface ProfileMcpModalProps {
  user: UserProfile;
  token: string;
  mcpToken: string;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
  onNewMcpToken: (token: string) => void;
}

export function ProfileMcpModal({
  user,
  token,
  mcpToken,
  onClose,
  onUpdated,
  onNewMcpToken,
}: ProfileMcpModalProps) {
  const [tab, setTab] = useState<"profile" | "mcp">("profile");
  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const updated = await apiFetch<UserProfile>("/api/profile", {
        method: "PATCH",
        token,
        body: {
          name,
          city,
          address,
          diet,
          allergens,
          default_budget: budget,
        },
      });
      onUpdated(updated);
      setMsg("Profile saved! Guardrails & ETA updated immediately.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  }

  async function handleRotateToken() {
    const res = await apiFetch<{ token: string }>("/api/auth/mcp-token", {
      method: "POST",
      token,
    });
    onNewMcpToken(res.token);
  }

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const mcpOrigin =
    API_BASE ||
    (typeof window !== "undefined" ? window.location.origin : "http://localhost:3000");
  const mcpUrl = `${mcpOrigin}/mcp`;
  const cursorConfig = JSON.stringify(
    {
      mcpServers: {
        "twiggy-genie": {
          url: mcpUrl,
          headers: {
            Authorization: `Bearer ${mcpToken}`,
          },
        },
      },
    },
    null,
    2
  );

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("profile")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                tab === "profile"
                  ? "bg-orange-100 text-orange-700"
                  : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              Safety Profile
            </button>
            <button
              type="button"
              onClick={() => setTab("mcp")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                tab === "mcp"
                  ? "bg-orange-100 text-orange-700"
                  : "text-slate-500 hover:bg-slate-100"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" /> Connect via MCP
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-700"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 max-h-[80vh] overflow-y-auto">
          {tab === "profile" ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {msg && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0" /> {msg}
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Name
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  >
                    {CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Delivery Address (locked against prompt injections)
                </label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Diet Guardrail
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  >
                    <option value="veg">Pure Veg</option>
                    <option value="jain">Jain Only</option>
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
                    min={50}
                    max={50000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-xl"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1.5">
                  Allergens (hard-blocked in Commerce + MCP code)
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

              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 rounded-xl bg-[#fc8019] hover:bg-orange-600 text-white font-semibold text-sm flex items-center justify-center gap-2 transition"
              >
                <Save className="w-4 h-4" />{" "}
                {saving ? "Saving..." : "Save Profile"}
              </button>
            </form>
          ) : (
            <div className="space-y-4 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Connect <strong>Claude Desktop</strong>,{" "}
                <strong>Cursor</strong>, or <strong>MCP Inspector</strong>{" "}
                directly to your personal Twiggy Genie account over Streamable
                HTTP MCP.
              </p>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    MCP Server URL
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("url", mcpUrl)}
                    className="text-orange-600 font-semibold flex items-center gap-1"
                  >
                    {copiedKey === "url" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}{" "}
                    Copy
                  </button>
                </div>
                <code className="block p-2.5 rounded-xl bg-slate-100 font-mono text-slate-800 break-all">
                  {mcpUrl}
                </code>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Your Per-User Bearer Token
                  </span>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleRotateToken}
                      className="text-slate-500 hover:text-slate-800 font-semibold"
                    >
                      Generate New
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText("tok", mcpToken)}
                      className="text-orange-600 font-semibold flex items-center gap-1"
                    >
                      {copiedKey === "tok" ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}{" "}
                      Copy
                    </button>
                  </div>
                </div>
                <code className="block p-2.5 rounded-xl bg-slate-100 font-mono text-slate-800 break-all">
                  {mcpToken}
                </code>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700">
                    Cursor / Claude MCP Config (Streamable HTTP)
                  </span>
                  <button
                    type="button"
                    onClick={() => copyText("cfg", cursorConfig)}
                    className="text-orange-600 font-semibold flex items-center gap-1"
                  >
                    {copiedKey === "cfg" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}{" "}
                    Copy JSON
                  </button>
                </div>
                <pre className="p-3 rounded-xl bg-slate-900 text-slate-100 font-mono text-[11px] overflow-x-auto">
                  {cursorConfig}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
