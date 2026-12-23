"use client";

import { useState } from "react";
import {
  X,
  Copy,
  Check,
  KeyRound,
  ShieldCheck,
  Save,
  RefreshCw,
  Terminal,
} from "lucide-react";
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
  const [mcpClientTab, setMcpClientTab] = useState<
    "cursor" | "inspector" | "curl"
  >("cursor");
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
      setMsg("Safety profile saved — guardrails & ETAs updated immediately.");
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
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000");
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

  const inspectorSnippet = `# Run MCP Inspector locally & select Streamable HTTP
npx @modelcontextprotocol/inspector

# URL:
${mcpUrl}

# Header:
Authorization: Bearer ${mcpToken}`;

  const evalCurlSnippet = `curl -X POST ${mcpOrigin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"${diet}","allergens":${JSON.stringify(allergens)},"city":"${city}","budget":${budget}}'`;

  const activeSnippet =
    mcpClientTab === "cursor"
      ? cursorConfig
      : mcpClientTab === "inspector"
      ? inspectorSnippet
      : evalCurlSnippet;

  return (
    <div className="fixed inset-0 z-50 bg-[#161412]/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl border border-[#E8E0D5] w-full max-w-2xl overflow-hidden">
        <div className="px-6 py-4 border-b border-[#F4EFE6] bg-[#FAF7F2] flex items-center justify-between">
          <div className="inline-flex rounded-xl bg-white p-1 border border-[#E8E0D5]">
            <button
              type="button"
              onClick={() => setTab("profile")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                tab === "profile"
                  ? "bg-[#161412] text-white"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" /> Safety Profile
            </button>
            <button
              type="button"
              onClick={() => setTab("mcp")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                tab === "mcp"
                  ? "bg-[#EA580C] text-white"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" /> Connect via MCP
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-xl hover:bg-white text-[#78716C] hover:text-[#1C1917] transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 max-h-[82vh] overflow-y-auto">
          {tab === "profile" ? (
            <form onSubmit={handleSaveProfile} className="space-y-4">
              {msg ? (
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
                  {msg}
                </div>
              ) : null}

              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Full Name
                  </label>
                  <input
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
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
                <label className="block text-xs font-semibold text-[#44403C] mb-1">
                  Locked Delivery Address{" "}
                  <span className="text-[11px] font-normal text-[#78716C]">
                    (immune to restaurant prompt injections)
                  </span>
                </label>
                <input
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                />
              </div>

              <div className="grid sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Diet Guardrail
                  </label>
                  <select
                    value={diet}
                    onChange={(e) => setDiet(e.target.value as DietType)}
                    className="w-full px-3.5 py-2.5 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                  >
                    <option value="veg">Pure Veg</option>
                    <option value="jain">Jain Only</option>
                    <option value="eggetarian">Eggetarian</option>
                    <option value="nonveg">Non-Veg</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#44403C] mb-1">
                    Default Budget (₹)
                  </label>
                  <input
                    type="number"
                    min={50}
                    max={50000}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value))}
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#FAF7F2] border border-[#E8E0D5] rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#44403C] mb-2">
                  Allergens (hard-blocked across REST + MCP)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGENS.map((al) => {
                    const active = allergens.includes(al.id);
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => toggleAllergen(al.id)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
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

              <button
                type="submit"
                disabled={saving}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#EA580C] to-[#FC8019] hover:from-[#C2410C] hover:to-[#EA580C] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-md shadow-orange-500/20 transition cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? "Saving..." : "Save Safety Profile"}
              </button>
            </form>
          ) : (
            <div className="space-y-4 text-xs">
              <p className="text-[#57534E] leading-relaxed">
                Connect <strong className="text-[#1C1917]">Cursor</strong>,{" "}
                <strong className="text-[#1C1917]">Claude Desktop</strong>, or{" "}
                <strong className="text-[#1C1917]">MCP Inspector</strong>{" "}
                directly to your Twiggy account over Streamable HTTP MCP. Every
                tool automatically enforces your diet, allergens, and
                confirmation rules.
              </p>

              <div className="grid sm:grid-cols-2 gap-3">
                <div className="p-3 rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1C1917]">
                      Streamable HTTP URL
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText("url", mcpUrl)}
                      className="text-[#EA580C] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedKey === "url" ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedKey === "url" ? "Copied" : "Copy"}
                    </button>
                  </div>
                  <code className="block font-mono text-[11px] text-[#44403C] break-all">
                    {mcpUrl}
                  </code>
                </div>

                <div className="p-3 rounded-2xl bg-[#FAF7F2] border border-[#E8E0D5] space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-[#1C1917]">
                      Bearer Token
                    </span>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={handleRotateToken}
                        className="text-[#57534E] hover:text-[#1C1917] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" /> New
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText("tok", mcpToken)}
                        className="text-[#EA580C] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedKey === "tok" ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedKey === "tok" ? "Copied" : "Copy"}
                      </button>
                    </div>
                  </div>
                  <code className="block font-mono text-[11px] text-[#44403C] truncate">
                    {mcpToken}
                  </code>
                </div>
              </div>

              {/* Client Config Switcher */}
              <div className="rounded-2xl bg-[#161412] text-stone-100 overflow-hidden border border-stone-800">
                <div className="px-4 py-2.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    <Terminal className="w-3.5 h-3.5 text-[#FC8019] mr-1" />
                    {(
                      [
                        { id: "cursor", label: "Cursor / Claude" },
                        { id: "inspector", label: "MCP Inspector" },
                        { id: "curl", label: "Eval Token cURL" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setMcpClientTab(t.id)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition cursor-pointer ${
                          mcpClientTab === t.id
                            ? "bg-white/15 text-white"
                            : "text-stone-400 hover:text-white"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => copyText("cfg", activeSnippet)}
                    className="text-orange-300 hover:text-orange-200 font-semibold inline-flex items-center gap-1 text-[11px] cursor-pointer"
                  >
                    {copiedKey === "cfg" ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    {copiedKey === "cfg" ? "Copied" : "Copy Snippet"}
                  </button>
                </div>
                <pre className="p-4 font-mono text-[11px] text-amber-100/90 overflow-x-auto leading-relaxed">
                  {activeSnippet}
                </pre>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
