"use client";

import { useState } from "react";
import { X, ShieldCheck } from "lucide-react";
import { API_BASE, apiFetch } from "@/lib/api";
import { ALLERGENS, CITIES, type DietType, type UserProfile } from "@/lib/types";
import { DIETS } from "@/lib/foodImages";
import type { ToastTone } from "@/components/ToastStack";

interface ProfileMcpModalProps {
  user: UserProfile;
  token: string;
  mcpToken: string;
  onClose: () => void;
  onUpdated: (user: UserProfile) => void;
  onNewMcpToken: (token: string) => void;
  onLogoutAll: () => Promise<void>;
  onNotify: (msg: string, tone?: ToastTone) => void;
}

export function ProfileMcpModal({
  user,
  token,
  mcpToken,
  onClose,
  onUpdated,
  onNewMcpToken,
  onLogoutAll,
  onNotify,
}: ProfileMcpModalProps) {
  const [tab, setTab] = useState<"safety" | "mcp">("safety");
  const [mcpClientTab, setMcpClientTab] = useState<
    "cursor" | "claude" | "inspector" | "curl"
  >("cursor");
  const [tokenRevealed, setTokenRevealed] = useState(false);
  const [revokeConfirm, setRevokeConfirm] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const [rotating, setRotating] = useState(false);

  const [name, setName] = useState(user.name);
  const [city, setCity] = useState(user.city);
  const [address, setAddress] = useState(user.address);
  const [diet, setDiet] = useState<DietType>(user.diet);
  const [allergens, setAllergens] = useState<string[]>(user.allergens);
  const [budget, setBudget] = useState(user.default_budget);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (id: string) => {
    setAllergens((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id]
    );
  };

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const updated = await apiFetch<UserProfile>("/api/profile", {
        method: "PATCH",
        token,
        body: {
          name: name.trim() || user.name,
          city,
          address: address.trim() || user.address,
          diet,
          allergens,
          default_budget: budget,
        },
      });
      onUpdated(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save profile");
    } finally {
      setSaving(false);
    }
  }

  async function handleRotateToken() {
    setRotating(true);
    try {
      const res = await apiFetch<{ token: string }>("/api/auth/mcp-token", {
        method: "POST",
        token,
      });
      onNewMcpToken(res.token);
    } catch (err) {
      onNotify(
        err instanceof Error ? err.message : "Failed to generate MCP token",
        "err"
      );
    } finally {
      setRotating(false);
    }
  }

  async function handleRevokeAll() {
    setRevoking(true);
    try {
      await onLogoutAll();
    } finally {
      setRevoking(false);
    }
  }

  function copyWithToast(text: string, label: string) {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard
        .writeText(text)
        .then(() => onNotify(`${label} copied to clipboard`, "ok"))
        .catch(() => onNotify("Unable to copy automatically", "warn"));
    }
  }

  const mcpOrigin =
    API_BASE ||
    (typeof window !== "undefined"
      ? window.location.origin
      : "http://localhost:3000");
  const mcpUrl = `${mcpOrigin}/mcp`;

  const maskedToken = tokenRevealed
    ? mcpToken
    : mcpToken.length > 16
    ? `${mcpToken.slice(0, 12)}••••••••••••••••••••${mcpToken.slice(-4)}`
    : "••••••••••••••••";

  const snippets: Record<"cursor" | "claude" | "inspector" | "curl", string> = {
    cursor: JSON.stringify(
      {
        mcpServers: {
          "twiggy-genie": {
            url: mcpUrl,
            headers: { Authorization: `Bearer ${mcpToken}` },
          },
        },
      },
      null,
      2
    ),
    claude: JSON.stringify(
      {
        mcpServers: {
          "twiggy-genie": {
            command: "npx",
            args: [
              "-y",
              "mcp-remote",
              mcpUrl,
              "--header",
              `Authorization: Bearer ${mcpToken}`,
            ],
          },
        },
      },
      null,
      2
    ),
    inspector: `npx @modelcontextprotocol/inspector \\\n  --transport streamable-http \\\n  --server-url ${mcpUrl} \\\n  --header "Authorization: Bearer ${mcpToken}"`,
    curl: `curl -X POST ${mcpOrigin}/api/eval/token \\\n  -H "Content-Type: application/json" \\\n  -d '{"diet":"${diet}","allergens":${JSON.stringify(
      allergens
    )},"city":"${city}","budget":${budget}}'`,
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#161412]/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-[#E8E0D5] shadow-elevated max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-6 py-4 border-b border-[#E8E0D5] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab("safety")}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition cursor-pointer ${
                tab === "safety"
                  ? "bg-[#161412] text-white"
                  : "text-[#57534E] hover:bg-[#F4EFE6]"
              }`}
            >
              Safety Profile
            </button>
            <button
              type="button"
              onClick={() => setTab("mcp")}
              className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition cursor-pointer ${
                tab === "mcp"
                  ? "bg-[#161412] text-white"
                  : "text-[#57534E] hover:bg-[#F4EFE6]"
              }`}
            >
              Connect via MCP
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg hover:bg-[#F4EFE6] text-[#57534E] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 overflow-y-auto space-y-5">
          {tab === "safety" ? (
            <>
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2">
                <ShieldCheck className="w-4 h-4 text-[#059669] shrink-0 mt-0.5" />
                <span>
                  Your delivery address, diet, and allergens can{" "}
                  <strong>only</strong> be edited here in your signed-in session
                  — external MCP clients and AI prompts can never alter them.
                </span>
              </div>

              {error ? (
                <div className="p-3 rounded-xl bg-[#FEF2F2] border border-red-200 text-xs text-red-800">
                  {error}
                </div>
              ) : null}

              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pf-name"
                      className="block text-xs font-semibold text-[#57534E] mb-1"
                    >
                      Full Name
                    </label>
                    <input
                      id="pf-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pf-city"
                      className="block text-xs font-semibold text-[#57534E] mb-1"
                    >
                      City
                    </label>
                    <select
                      id="pf-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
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
                  <label
                    htmlFor="pf-addr"
                    className="block text-xs font-semibold text-[#57534E] mb-1"
                  >
                    Delivery Address
                  </label>
                  <input
                    id="pf-addr"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] focus:bg-white transition"
                  />
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#57534E] mb-1.5">
                    Diet
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {DIETS.map((d) => {
                      const sel = diet === d.id;
                      return (
                        <button
                          key={d.id}
                          type="button"
                          onClick={() => setDiet(d.id)}
                          className={`text-left p-2.5 rounded-xl border text-xs transition cursor-pointer ${
                            sel
                              ? "border-[#EA580C] bg-orange-50 ring-1 ring-[#EA580C] font-semibold"
                              : "border-[#E8E0D5] bg-white hover:bg-[#F4EFE6]"
                          }`}
                        >
                          <div className="flex items-center gap-1.5 text-[#1C1917]">
                            <span
                              className="w-2 h-2 rounded-full"
                              style={{ backgroundColor: d.dot }}
                            />
                            {d.label}
                          </div>
                          <div className="text-[11px] text-[#57534E] font-normal mt-0.5">
                            {d.sub}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-semibold text-[#57534E] mb-1.5">
                    Allergens
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {ALLERGENS.map((al) => {
                      const act = allergens.includes(al.id);
                      return (
                        <button
                          key={al.id}
                          type="button"
                          onClick={() => toggleAllergen(al.id)}
                          className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition cursor-pointer ${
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

                <div>
                  <label
                    htmlFor="pf-budget"
                    className="block text-xs font-semibold text-[#57534E] mb-1"
                  >
                    Default Budget (₹)
                  </label>
                  <input
                    id="pf-budget"
                    type="number"
                    min={100}
                    max={50000}
                    step={50}
                    value={budget}
                    onChange={(e) => setBudget(Number(e.target.value) || 500)}
                    className="w-40 px-3 py-2 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm font-mono tabular-nums focus:bg-white transition"
                  />
                </div>

                <button
                  type="submit"
                  disabled={saving}
                  className="w-full py-2.5 rounded-xl btn-primary font-semibold text-sm min-h-[42px] disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving..." : "Save Safety Profile"}
                </button>
              </form>

              <div className="pt-4 border-t border-[#E8E0D5]">
                {!revokeConfirm ? (
                  <button
                    type="button"
                    onClick={() => setRevokeConfirm(true)}
                    className="px-3.5 py-2 rounded-lg bg-[#FEF2F2] border border-red-200 text-xs font-semibold text-[#DC2626] hover:bg-red-100 transition cursor-pointer"
                  >
                    Log out of all devices &amp; revoke all MCP tokens
                  </button>
                ) : (
                  <div className="p-3 rounded-xl bg-[#FEF2F2] border border-red-300 flex flex-wrap items-center justify-between gap-2 text-xs text-red-900">
                    <span>
                      Revoke all active session &amp; MCP tokens and sign out?
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={revoking}
                        onClick={handleRevokeAll}
                        className="px-3 py-1.5 rounded bg-[#DC2626] text-white font-semibold disabled:opacity-50 cursor-pointer"
                      >
                        {revoking ? "Revoking..." : "Confirm Revoke"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setRevokeConfirm(false)}
                        className="px-3 py-1.5 rounded bg-white border border-red-200 font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-[#FAF7F2] border border-[#E8E0D5] space-y-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#57534E]">
                    Streamable HTTP Endpoint
                  </span>
                  <span className="font-mono text-[#059669] font-semibold">
                    ACTIVE
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <code className="flex-1 px-3 py-2 rounded-lg bg-white border border-[#E8E0D5] font-mono text-xs text-[#1C1917] truncate">
                    {mcpUrl}
                  </code>
                  <button
                    type="button"
                    onClick={() => copyWithToast(mcpUrl, "MCP Endpoint URL")}
                    className="px-3 py-2 rounded-lg bg-[#F4EFE6] hover:bg-stone-200 text-xs font-semibold text-[#1C1917] cursor-pointer"
                  >
                    Copy
                  </button>
                </div>

                <div className="flex items-center justify-between text-xs pt-1">
                  <span className="font-semibold text-[#57534E]">
                    Personal MCP Token
                  </span>
                  <span className="font-mono text-[#78716C]">
                    Up to 10 active
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[#161412] text-orange-300 font-mono text-xs truncate">
                    {maskedToken}
                  </code>
                  <button
                    type="button"
                    onClick={() => setTokenRevealed((r) => !r)}
                    className="px-3 py-2 rounded-lg bg-white border border-[#E8E0D5] text-xs font-semibold text-[#1C1917] hover:bg-[#F4EFE6] cursor-pointer"
                  >
                    {tokenRevealed ? "Hide" : "Reveal"}
                  </button>
                  <button
                    type="button"
                    onClick={() => copyWithToast(mcpToken, "MCP Bearer Token")}
                    className="px-3 py-2 rounded-lg bg-white border border-[#E8E0D5] text-xs font-semibold text-[#1C1917] hover:bg-[#F4EFE6] cursor-pointer"
                  >
                    Copy
                  </button>
                  <button
                    type="button"
                    disabled={rotating}
                    onClick={handleRotateToken}
                    className="px-3 py-2 rounded-lg bg-orange-50 border border-orange-200 text-[#C2410C] text-xs font-semibold hover:bg-orange-100 disabled:opacity-50 cursor-pointer"
                  >
                    {rotating ? "..." : "Rotate"}
                  </button>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {(
                    [
                      { id: "cursor", label: "Cursor" },
                      { id: "claude", label: "Claude Desktop" },
                      { id: "inspector", label: "MCP Inspector" },
                      { id: "curl", label: "cURL" },
                    ] as const
                  ).map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setMcpClientTab(c.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        mcpClientTab === c.id
                          ? "bg-[#161412] text-white"
                          : "bg-[#F4EFE6] text-[#57534E] hover:text-[#1C1917]"
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                <div className="relative rounded-xl bg-[#161412] text-stone-200 p-4 font-mono text-xs overflow-x-auto">
                  <button
                    type="button"
                    onClick={() =>
                      copyWithToast(snippets[mcpClientTab], "Client config")
                    }
                    className="absolute top-3 right-3 px-2.5 py-1 rounded bg-stone-800 hover:bg-stone-700 text-stone-200 text-[11px] font-sans font-semibold cursor-pointer"
                  >
                    Copy
                  </button>
                  <pre className="pr-16 whitespace-pre">
                    {snippets[mcpClientTab]}
                  </pre>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
