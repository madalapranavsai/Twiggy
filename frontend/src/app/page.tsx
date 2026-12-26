"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  MapPin,
  ChevronDown,
  Users,
  ShieldCheck,
  LogOut,
  Mic,
  Volume2,
  VolumeX,
  Trash2,
  ArrowUp,
  Loader2,
  X,
} from "lucide-react";
import { apiFetch, streamGenieChat, subscribeOrderStream } from "@/lib/api";
import type {
  Cart,
  ChatMessageItem,
  ContextSuggestions,
  Order,
  ToolCallTrace,
  UserProfile,
} from "@/lib/types";
import { AuthGate } from "@/components/AuthGate";
import { BrandMark } from "@/components/BrandMark";
import { ToolTrace } from "@/components/ToolTrace";
import { CartPanel } from "@/components/CartPanel";
import { MessageMarkdown } from "@/components/MessageMarkdown";
import {
  ToastStack,
  type ToastItem,
  type ToastTone,
} from "@/components/ToastStack";
import {
  dietLabel,
  FOOD_IMAGES,
  formatInr,
  getCuisineImage,
} from "@/lib/foodImages";

const OrderTracker = dynamic(
  () => import("@/components/OrderTracker").then((m) => m.OrderTracker),
  { ssr: false }
);
const CatalogueTab = dynamic(
  () => import("@/components/CatalogueTab").then((m) => m.CatalogueTab),
  { ssr: false }
);
const ProfileMcpModal = dynamic(
  () => import("@/components/ProfileMcpModal").then((m) => m.ProfileMcpModal),
  { ssr: false }
);
const GroupOrderModal = dynamic(
  () => import("@/components/GroupOrderModal").then((m) => m.GroupOrderModal),
  { ssr: false }
);

const EMPTY_CART: Cart = {
  restaurant_id: null,
  restaurant_name: null,
  restaurant_is_open: null,
  items: [],
  item_count: 0,
  subtotal: 0,
  delivery_fee: 0,
  tax: 0,
  total: 0,
  eta_minutes: null,
  warnings: [],
};

const QUICK_PROMPTS: Array<{ tag: string; prompt: string }> = [
  {
    tag: "Under ₹300",
    prompt: "Order something spicy under ₹300 that arrives in 30 mins",
  },
  {
    tag: "Hinglish",
    prompt: "Bhai kuch tasty veg dinner bhejo 350 ke andar",
  },
  {
    tag: "Jain Lunch",
    prompt: "Get me a light Jain lunch",
  },
  {
    tag: "Double Up",
    prompt: "Make it two",
  },
  {
    tag: "Chef Pick",
    prompt: "Order from Dosa Junction 7, whatever they recommend",
  },
];

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult:
    | ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void)
    | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}

function formatTimeIst(iso?: string): string {
  const d = iso ? new Date(iso) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(
    d.getMinutes()
  ).padStart(2, "0")} IST`;
}

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string>("");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hydrated, setHydrated] = useState(false);

  // Defaults to Explore Kitchens like the designer prototype; Genie & Orders 1 tap away
  const [activeTab, setActiveTab] = useState<"explore" | "chat" | "orders">(
    "explore"
  );
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [clearChatConfirm, setClearChatConfirm] = useState(false);
  const [advanceAllowed, setAdvanceAllowed] = useState(true);

  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [orders, setOrders] = useState<Order[]>([]);
  const [contextInfo, setContextInfo] = useState<ContextSuggestions | null>(
    null
  );

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  // Voice ordering (Web Speech API speech-in + TTS speech-out)
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const notify = useCallback((message: string, tone: ToastTone = "default") => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const savedTok = localStorage.getItem("twiggy_token");
    const savedMcp = localStorage.getItem("twiggy_mcp_token");
    if (savedTok) {
      apiFetch<UserProfile>("/api/profile", { token: savedTok })
        .then((u) => {
          setToken(savedTok);
          setMcpToken(savedMcp || savedTok);
          setUser(u);
        })
        .catch(() => {
          localStorage.removeItem("twiggy_token");
          localStorage.removeItem("twiggy_mcp_token");
        })
        .finally(() => setHydrated(true));
    } else {
      setHydrated(true);
    }
  }, []);

  const refreshAll = useCallback(async (authTok: string) => {
    const [c, o, h, ctx] = await Promise.all([
      apiFetch<Cart>("/api/cart", { token: authTok }).catch(() => EMPTY_CART),
      apiFetch<Order[]>("/api/orders", { token: authTok }).catch(() => []),
      apiFetch<
        Array<{
          id: string;
          role: "user" | "assistant";
          content: string;
          tool_calls: ToolCallTrace[];
          created_at: string;
        }>
      >("/api/chat/history", { token: authTok }).catch(() => []),
      apiFetch<ContextSuggestions>("/api/context/suggestions", {
        token: authTok,
      }).catch(() => null),
    ]);
    setCart(c);
    setOrders(o);
    setContextInfo(ctx);
    if (h.length > 0) {
      setMessages(
        h.map((m) => ({
          id: m.id,
          role: m.role,
          content: m.content,
          tool_calls: m.tool_calls,
          created_at: m.created_at,
        }))
      );
    }
  }, []);

  const userCity = user?.city ?? "";
  const userDiet = user?.diet ?? "";
  const userAllergensKey = user?.allergens.join(",") ?? "";

  useEffect(() => {
    if (!token || !userCity) return;

    refreshAll(token);

    const unsubscribe = subscribeOrderStream(token, (data) => {
      const eventKey = `${data.order_id}:${data.status}`;
      setMessages((prev) => {
        if (
          prev.some(
            (m) =>
              m.role === "system_order" &&
              m.order_event &&
              `${m.order_event.order_id}:${m.order_event.status}` === eventKey
          )
        ) {
          return prev;
        }
        return [
          ...prev,
          {
            id: `ord_ev_${Date.now()}_${Math.random()}`,
            role: "system_order",
            content: `${data.restaurant_name} (${data.order_id}): ${data.status.replaceAll("_", " ")} — ${data.note}`,
            order_event: data,
            created_at: data.timestamp,
          },
        ];
      });
      notify(
        `${data.order_id} · ${data.status.replaceAll("_", " ")}`,
        data.status === "CANCELLED" ? "warn" : "ok"
      );
      apiFetch<Order[]>("/api/orders", { token })
        .then(setOrders)
        .catch(() => {});
      apiFetch<ContextSuggestions>("/api/context/suggestions", { token })
        .then(setContextInfo)
        .catch(() => {});
    });

    return () => {
      unsubscribe();
    };
  }, [token, userCity, userDiet, userAllergensKey, refreshAll, notify]);

  useEffect(() => {
    if (activeTab === "chat") {
      chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, streaming, activeTab]);

  function handleAuthenticated(
    tok: string,
    mcpTok: string,
    profile: UserProfile
  ) {
    localStorage.setItem("twiggy_token", tok);
    localStorage.setItem("twiggy_mcp_token", mcpTok);
    setToken(tok);
    setMcpToken(mcpTok);
    setUser(profile);
    notify(`Signed in as ${profile.name} · ${profile.city}`, "ok");
  }

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem("twiggy_token");
    localStorage.removeItem("twiggy_mcp_token");
    setToken(null);
    setMcpToken("");
    setUser(null);
    setMessages([]);
    setCart(EMPTY_CART);
    setOrders([]);
    setContextInfo(null);
    setShowProfileModal(false);
    setShowGroupModal(false);
    setMobileCartOpen(false);
    setClearChatConfirm(false);
  }, []);

  useEffect(() => {
    function onStorage(ev: StorageEvent) {
      if (ev.key === "twiggy_token" && !ev.newValue) {
        clearLocalSession();
      }
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [clearLocalSession]);

  function handleLogout() {
    const activeToken = token;
    clearLocalSession();
    notify("Signed out");
    if (activeToken) {
      apiFetch("/api/auth/logout", {
        method: "POST",
        token: activeToken,
      }).catch(() => {});
    }
  }

  async function handleLogoutAll() {
    const activeToken = token;
    if (activeToken) {
      await apiFetch("/api/auth/logout-all", {
        method: "POST",
        token: activeToken,
      }).catch(() => {});
    }
    clearLocalSession();
    notify("Signed out of all devices and revoked all MCP tokens", "warn");
  }

  const sendMessage = useCallback(
    async (text: string) => {
      if (!token || !text.trim() || streaming) return;
      const trimmed = text.trim();
      setInput("");
      setClearChatConfirm(false);
      setActiveTab("chat");
      setMobileCartOpen(false);

      const nowIso = new Date().toISOString();
      const userMsg: ChatMessageItem = {
        id: `u_${Date.now()}`,
        role: "user",
        content: trimmed,
        created_at: nowIso,
      };
      const assistantId = `a_${Date.now() + 1}`;
      const assistantPlaceholder: ChatMessageItem = {
        id: assistantId,
        role: "assistant",
        content: "",
        tool_calls: [],
        created_at: nowIso,
      };

      setMessages((prev) => [...prev, userMsg, assistantPlaceholder]);
      setStreaming(true);

      let fullReply = "";

      try {
        await streamGenieChat(token, trimmed, {
          onToken: (chunk) => {
            fullReply += chunk;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + chunk } : m
              )
            );
          },
          onToolCall: (tc) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, tool_calls: [...(m.tool_calls || []), tc] }
                  : m
              )
            );
          },
          onToolResult: (tc) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      tool_calls: (m.tool_calls || []).map((old) =>
                        old.id === tc.id ? tc : old
                      ),
                    }
                  : m
              )
            );
          },
          onCart: (updatedCart) => {
            setCart(updatedCart);
          },
          onOrderStatus: () => {
            apiFetch<Order[]>("/api/orders", { token })
              .then(setOrders)
              .catch(() => {});
            apiFetch<ContextSuggestions>("/api/context/suggestions", { token })
              .then(setContextInfo)
              .catch(() => {});
          },
          onDone: () => {
            if (
              voiceReply &&
              fullReply &&
              typeof window !== "undefined" &&
              "speechSynthesis" in window
            ) {
              window.speechSynthesis.cancel();
              const utter = new SpeechSynthesisUtterance(
                fullReply.replace(/[*#`]/g, "").slice(0, 320)
              );
              utter.lang = "en-IN";
              window.speechSynthesis.speak(utter);
            }
          },
          onError: (errMsg) => {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: `⚠️ ${errMsg}` } : m
              )
            );
          },
        });
      } finally {
        setStreaming(false);
      }
    },
    [token, streaming, voiceReply]
  );

  function toggleVoiceInput() {
    if (typeof window === "undefined") return;
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) {
      notify(
        "Voice input requires Chrome, Edge, or Safari Web Speech API.",
        "warn"
      );
      return;
    }
    const rec = new Ctor();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || "";
      if (transcript) {
        setInput(transcript);
        sendMessage(transcript);
      }
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  }

  const handleUpdateCartQty = useCallback(
    async (dishId: string, newQty: number) => {
      if (!token) return;
      try {
        const updated = await apiFetch<Cart>("/api/cart/items", {
          method: "POST",
          token,
          body: { dish_id: dishId, quantity: newQty, set_quantity: true },
        });
        setCart(updated);
      } catch (err) {
        notify(
          err instanceof Error ? err.message : "Could not update cart",
          "err"
        );
      }
    },
    [token, notify]
  );

  const handleClearCart = useCallback(async () => {
    if (!token) return;
    const updated = await apiFetch<Cart>("/api/cart", {
      method: "DELETE",
      token,
    });
    setCart(updated);
    notify("Cart cleared");
  }, [token, notify]);

  async function handleClearChatConfirmed() {
    if (!token) return;
    await apiFetch("/api/chat/history", { method: "DELETE", token });
    setMessages([]);
    setClearChatConfirm(false);
    notify("Conversation cleared");
  }

  async function handleCancelOrder(orderId: string) {
    if (!token) return;
    try {
      await apiFetch(`/api/orders/${orderId}/cancel`, {
        method: "POST",
        token,
      });
      const fresh = await apiFetch<Order[]>("/api/orders", { token });
      setOrders(fresh);
      notify(`Order ${orderId} cancelled`, "warn");
    } catch (err) {
      notify(
        err instanceof Error ? err.message : "Could not cancel order",
        "err"
      );
    }
  }

  async function handleAdvanceOrder(orderId: string) {
    if (!token) return;
    try {
      await apiFetch(`/api/orders/${orderId}/advance`, {
        method: "POST",
        token,
      });
      const fresh = await apiFetch<Order[]>("/api/orders", { token });
      setOrders(fresh);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Could not advance stage";
      if (msg.includes("403") || msg.toLowerCase().includes("disabled")) {
        setAdvanceAllowed(false);
        notify(
          "Manual stage advance is disabled in production — simulator advances automatically.",
          "warn"
        );
      } else {
        notify(msg, "err");
      }
    }
  }

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-semibold text-[#57534E]">
          <BrandMark size={34} />
          <span>Warming up Twiggy Genie...</span>
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return (
      <>
        <AuthGate onAuthenticated={handleAuthenticated} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const activeOrderCount = orders.filter(
    (o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"
  ).length;
  const activeOrder =
    orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ||
    null;

  // Detect active preview awaiting confirmation from recent assistant tool traces
  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");
  const orderAlreadyPlaced = Boolean(
    lastAssistant?.tool_calls?.some(
      (tc) => tc.name === "place_order" && !tc.is_error
    )
  );
  const highValueNeedsSecond = Boolean(
    !streaming &&
      lastAssistant?.tool_calls?.some(
        (tc) =>
          tc.name === "place_order" &&
          tc.is_error &&
          String(tc.result?.code || tc.result?.error || "").includes(
            "HIGH_VALUE"
          )
      )
  );
  let awaitingPreview: Record<string, unknown> | null = null;
  if (!streaming && !orderAlreadyPlaced && cart.items.length > 0) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.role !== "assistant" || !m.tool_calls) continue;
      if (m.tool_calls.some((tc) => tc.name === "place_order" && !tc.is_error)) {
        break;
      }
      const pv = [...m.tool_calls]
        .reverse()
        .find((tc) => tc.name === "preview_order" && !tc.is_error && tc.result);
      if (pv?.result) {
        awaitingPreview = pv.result;
        break;
      }
    }
  }

  const showCartRail = activeTab === "explore" || activeTab === "chat";

  const renderTabButton = (
    id: "explore" | "chat" | "orders",
    label: string,
    badge: number
  ) => {
    const active = activeTab === id;
    return (
      <button
        type="button"
        onClick={() => setActiveTab(id)}
        className={`relative px-3.5 py-2 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
          active ? "text-[#1C1917]" : "text-[#57534E] hover:text-[#1C1917]"
        }`}
      >
        <span>{label}</span>
        {badge > 0 ? (
          <span className="ml-1.5 inline-flex items-center justify-center px-1.5 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#EA580C] text-white">
            {badge}
          </span>
        ) : null}
        {active ? (
          <span className="absolute bottom-0 inset-x-3 h-[2px] bg-[#EA580C] rounded-full" />
        ) : null}
      </button>
    );
  };

  const featuredPick = contextInfo?.picks?.[0] || null;
  const usualImg = featuredPick
    ? getCuisineImage(
        featuredPick.cuisine,
        featuredPick.dish_name,
        featuredPick.dish_id
      )
    : FOOD_IMAGES.dosa;

  return (
    <div className="min-h-screen flex flex-col pb-20 lg:pb-8">
      {/* Sticky Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E8E0D5]">
        <div className="max-w-[1380px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand + Location & Safety Strip */}
          <div className="flex items-center gap-4 min-w-0">
            <button
              type="button"
              onClick={() => setActiveTab("explore")}
              className="flex items-center gap-2.5 shrink-0 cursor-pointer"
            >
              <BrandMark size={34} />
              <span className="font-display font-bold text-lg tracking-tight text-[#1C1917] hidden sm:inline">
                Twiggy Genie
              </span>
            </button>

            <div className="hidden md:block h-5 w-px bg-[#E8E0D5]" />

            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="hidden md:flex items-center gap-2 text-left group min-w-0 cursor-pointer"
              title="Edit delivery address & safety guardrails"
            >
              <MapPin className="w-4 h-4 text-[#EA580C] shrink-0" />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#1C1917] group-hover:text-[#C2410C] transition-colors">
                  <span>{user.city}</span>
                  <span className="text-[#E8E0D5]">·</span>
                  <span className="text-[#059669]">
                    {dietLabel(user.diet)}
                  </span>
                  <span className="text-[#E8E0D5]">·</span>
                  <span className="text-[#DC2626]">
                    {user.allergens.length} allergen
                    {user.allergens.length === 1 ? "" : "s"}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 text-[#78716C]" />
                </div>
                <div className="text-[11px] text-[#57534E] truncate max-w-[230px]">
                  {user.address}
                </div>
              </div>
            </button>
          </div>

          {/* Center: Clean Underline Tabs */}
          <nav
            className="hidden lg:flex items-center gap-1 h-16"
            aria-label="Primary"
          >
            {renderTabButton("explore", "Explore Kitchens", 0)}
            {renderTabButton("chat", "Genie Concierge", 0)}
            {renderTabButton("orders", "Live Orders", activeOrderCount)}
          </nav>

          {/* Right: Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGroupModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#F4EFE6] hover:bg-stone-200/70 text-xs sm:text-sm font-semibold text-[#1C1917] min-h-[38px] transition cursor-pointer"
            >
              <Users className="w-4 h-4 text-[#C2410C]" />
              <span className="hidden sm:inline">Group Order</span>
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E8E0D5] bg-white hover:bg-[#F4EFE6] text-xs sm:text-sm font-semibold text-[#1C1917] min-h-[38px] transition cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4 text-[#059669]" />
              <span className="hidden sm:inline">Profile &amp; MCP</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl border border-[#E8E0D5] bg-white hover:bg-[#FEF2F2] hover:text-[#DC2626] text-[#57534E] min-h-[38px] min-w-[38px] flex items-center justify-center transition cursor-pointer"
              title="Sign out"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Mobile/Tablet Nav Strip */}
        <div className="lg:hidden border-t border-[#E8E0D5] bg-white px-4 flex items-center justify-between gap-2 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1">
            {renderTabButton("explore", "Kitchens", 0)}
            {renderTabButton("chat", "Genie", 0)}
            {renderTabButton("orders", "Orders", activeOrderCount)}
          </div>
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="shrink-0 text-[11px] font-semibold text-[#059669] cursor-pointer"
          >
            {user.city} · {dietLabel(user.diet)}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-[1380px] w-full mx-auto px-4 sm:px-6 pt-6">
        {showCartRail ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 min-w-0">
              {activeTab === "explore" ? (
                <CatalogueTab
                  token={token}
                  user={user}
                  onCartUpdated={(c) => setCart(c)}
                  onOpenChat={() => setActiveTab("chat")}
                  onNotify={notify}
                />
              ) : (
                /* Genie Concierge Tab */
                <section className="bg-white border border-[#E8E0D5] rounded-2xl shadow-card flex flex-col h-[calc(100vh-8.2rem)] min-h-[540px] overflow-hidden">
                  <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-4 bg-[#FAF7F2]/40">
                    {messages.length === 0 ? (
                      <div className="py-2 space-y-5">
                        <div>
                          <div className="text-xs font-medium text-[#57534E]">
                            {contextInfo
                              ? `${contextInfo.meal_slot} in ${contextInfo.city} · ${contextInfo.weather.temp_c} ${contextInfo.weather.condition}`
                              : `Ordering in ${user.city}`}
                          </div>
                          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[#1C1917] mt-1">
                            Order with Genie
                          </h1>
                          <p className="text-sm text-[#57534E] mt-1">
                            Tell us what you feel like eating in English or
                            Hinglish. Every suggestion respects your{" "}
                            <strong>{dietLabel(user.diet)}</strong> profile
                            {user.allergens.length > 0
                              ? ` and blocks ${user.allergens
                                  .map((a) => a.replace("_", " "))
                                  .join(", ")}`
                              : " and allergen guardrails"}
                            .
                          </p>
                        </div>

                        {/* Usual Order / Featured Safe Pick Card with Real Photo */}
                        {contextInfo?.usual_prompt || featuredPick ? (
                          <div className="rounded-2xl bg-white border border-[#E8E0D5] overflow-hidden shadow-card flex flex-col sm:flex-row items-stretch">
                            <img
                              src={usualImg}
                              alt={
                                featuredPick?.dish_name ||
                                "Signature Indian meal"
                              }
                              className="w-full sm:w-40 h-32 sm:h-auto object-cover shrink-0"
                            />
                            <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                              <div>
                                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                                  {contextInfo?.usual_prompt
                                    ? "Your Usual Order"
                                    : `Safe ${contextInfo?.meal_slot || "Meal"} Pick`}
                                </div>
                                <div className="font-display font-semibold text-base text-[#1C1917] mt-0.5">
                                  {contextInfo?.usual_prompt
                                    ? contextInfo.usual_prompt
                                    : `${featuredPick?.dish_name} · ${featuredPick?.restaurant_name}`}
                                </div>
                                {featuredPick ? (
                                  <div className="text-xs text-[#57534E] mt-0.5 font-mono">
                                    {formatInr(featuredPick.price)} · ~
                                    {featuredPick.eta_minutes} mins ·{" "}
                                    {user.city}
                                  </div>
                                ) : null}
                              </div>
                              <div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    sendMessage(
                                      contextInfo?.usual_prompt ||
                                        `Order ${featuredPick?.dish_name} from ${featuredPick?.restaurant_name}`
                                    )
                                  }
                                  className="px-3.5 py-2 rounded-lg btn-primary text-xs font-semibold cursor-pointer"
                                >
                                  {contextInfo?.usual_prompt
                                    ? "Reorder & Preview"
                                    : "Order & Preview"}
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : null}

                        {/* Quick Requests */}
                        <div>
                          <div className="text-xs font-semibold text-[#57534E] mb-2.5">
                            Quick requests
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {QUICK_PROMPTS.map((qp) => (
                              <button
                                key={qp.prompt}
                                type="button"
                                onClick={() => sendMessage(qp.prompt)}
                                className="text-left p-3 rounded-xl bg-white hover:bg-[#F4EFE6]/70 border border-[#E8E0D5] transition-colors cursor-pointer"
                              >
                                <div className="text-[11px] font-semibold text-[#C2410C]">
                                  {qp.tag}
                                </div>
                                <div className="text-xs text-[#1C1917] font-medium mt-0.5 line-clamp-2">
                                  {qp.prompt}
                                </div>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <>
                        {messages.map((m) => {
                          if (m.role === "user") {
                            return (
                              <div key={m.id} className="flex justify-end">
                                <div className="max-w-[82%] px-4 py-2.5 rounded-2xl rounded-br-sm bg-[#161412] text-white text-sm">
                                  <div className="whitespace-pre-wrap">
                                    {m.content}
                                  </div>
                                  {m.created_at ? (
                                    <div className="text-[10px] font-mono text-stone-400 mt-1 text-right">
                                      {formatTimeIst(m.created_at)}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            );
                          }

                          if (m.role === "system_order") {
                            const ev = m.order_event;
                            return (
                              <div key={m.id} className="flex justify-center">
                                <div className="w-full max-w-lg px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-3 text-xs">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-2 h-2 rounded-full bg-[#059669] shrink-0" />
                                    <div className="truncate">
                                      {ev ? (
                                        <>
                                          <span className="font-mono font-semibold text-emerald-950">
                                            {ev.order_id}
                                          </span>{" "}
                                          · {ev.status.replaceAll("_", " ")} —{" "}
                                          <span className="text-emerald-900">
                                            {ev.note}
                                          </span>
                                        </>
                                      ) : (
                                        <span className="text-emerald-950 font-medium">
                                          {m.content}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab("orders")}
                                    className="shrink-0 font-semibold text-[#059669] hover:underline cursor-pointer"
                                  >
                                    Track
                                  </button>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <div
                              key={m.id}
                              className="flex items-start gap-2.5"
                            >
                              <div className="shrink-0 mt-0.5">
                                <BrandMark size={28} />
                              </div>
                              <div className="flex-1 min-w-0 max-w-[92%]">
                                {m.tool_calls && m.tool_calls.length > 0 ? (
                                  <ToolTrace calls={m.tool_calls} />
                                ) : null}
                                <div className="bg-white border border-[#E8E0D5] rounded-2xl rounded-tl-sm p-4 shadow-card">
                                  {m.content ? (
                                    <MessageMarkdown content={m.content} />
                                  ) : (
                                    <div className="flex items-center gap-2 text-xs text-[#57534E]">
                                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#EA580C]" />
                                      <span className="font-mono">
                                        Checking kitchen availability &amp;
                                        safety profile
                                      </span>
                                      <span className="inline-flex gap-1">
                                        <span className="w-1 h-1 rounded-full bg-[#EA580C] typing-dot" />
                                        <span className="w-1 h-1 rounded-full bg-[#EA580C] typing-dot" />
                                        <span className="w-1 h-1 rounded-full bg-[#EA580C] typing-dot" />
                                      </span>
                                    </div>
                                  )}
                                  {m.created_at && m.content ? (
                                    <div className="text-[10px] font-mono text-[#78716C] mt-2">
                                      {formatTimeIst(m.created_at)}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                        <div ref={chatBottomRef} />
                      </>
                    )}
                  </div>

                  {/* Confirmation Quick-Action Bar */}
                  {awaitingPreview && !streaming ? (
                    <div className="px-4 py-2.5 bg-[#F4EFE6] border-t border-[#E8E0D5] flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-medium text-[#57534E] font-mono">
                        {String(awaitingPreview.confirmation_id || "Preview")}{" "}
                        awaiting confirmation
                      </span>
                      <div className="flex items-center gap-2">
                        {Boolean(
                          awaitingPreview.requires_high_value_confirmation
                        ) || highValueNeedsSecond ? (
                          <button
                            type="button"
                            onClick={() => sendMessage("Yes, confirm")}
                            className="px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[36px] bg-[#D97706] hover:bg-amber-700 text-white transition cursor-pointer"
                          >
                            {highValueNeedsSecond
                              ? `Confirm High-Value Order (${formatInr(
                                  Number(awaitingPreview.total)
                                )}) — Final`
                              : `Confirm High-Value Order (>₹2,000)`}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => sendMessage("Yes, place the order")}
                            className="px-3.5 py-2 rounded-lg text-xs font-semibold min-h-[36px] bg-[#059669] hover:bg-emerald-700 text-white transition cursor-pointer"
                          >
                            Yes, place order (
                            {formatInr(Number(awaitingPreview.total))})
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setActiveTab("explore")}
                          className="px-3 py-2 rounded-lg bg-white border border-[#E8E0D5] text-xs font-semibold text-[#1C1917] hover:bg-[#F4EFE6] min-h-[36px] transition cursor-pointer"
                        >
                          Modify cart
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* Inline Clear Chat Confirmation */}
                  {clearChatConfirm ? (
                    <div className="px-4 py-2 bg-[#FEF2F2] border-t border-red-200 flex items-center justify-between text-xs text-red-900">
                      <span>Clear this conversation?</span>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={handleClearChatConfirmed}
                          className="px-2.5 py-1 rounded bg-[#DC2626] text-white font-semibold cursor-pointer"
                        >
                          Clear
                        </button>
                        <button
                          type="button"
                          onClick={() => setClearChatConfirm(false)}
                          className="px-2.5 py-1 rounded bg-white border border-red-200 font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {/* Composer */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      sendMessage(input);
                    }}
                    className="p-3 sm:p-3.5 bg-white border-t border-[#E8E0D5] flex items-center gap-2"
                  >
                    <button
                      type="button"
                      onClick={toggleVoiceInput}
                      className={`p-2.5 rounded-xl border min-h-[42px] min-w-[42px] flex items-center justify-center transition-all cursor-pointer ${
                        listening
                          ? "bg-[#EA580C] text-white border-[#EA580C] animate-pulse-ring"
                          : "bg-[#F4EFE6] border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
                      }`}
                      title="Voice ordering (en-IN)"
                      aria-label="Voice ordering"
                    >
                      <Mic className="w-4 h-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setVoiceReply((v) => !v)}
                      className={`p-2.5 rounded-xl border min-h-[42px] min-w-[42px] flex items-center justify-center transition cursor-pointer ${
                        voiceReply
                          ? "bg-orange-50 text-[#C2410C] border-[#EA580C]/40"
                          : "bg-[#F4EFE6] border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
                      }`}
                      title="Voice replies"
                      aria-label="Voice replies"
                    >
                      {voiceReply ? (
                        <Volume2 className="w-4 h-4" />
                      ) : (
                        <VolumeX className="w-4 h-4" />
                      )}
                    </button>

                    <input
                      type="text"
                      value={input}
                      onChange={(e) => setInput(e.target.value)}
                      disabled={streaming}
                      placeholder={
                        listening
                          ? "Listening... speak your order"
                          : "Ask in English or Hinglish — e.g. 'spicy veg dinner under ₹350'..."
                      }
                      className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-sm text-[#1C1917] placeholder:text-[#78716C] focus:bg-white min-h-[42px] transition"
                    />

                    {messages.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => setClearChatConfirm((v) => !v)}
                        className="p-2.5 rounded-xl bg-[#F4EFE6] border border-[#E8E0D5] text-[#57534E] hover:text-[#DC2626] min-h-[42px] min-w-[42px] flex items-center justify-center transition cursor-pointer"
                        title="Clear chat"
                        aria-label="Clear chat"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    ) : null}

                    <button
                      type="submit"
                      disabled={streaming || !input.trim()}
                      className="px-4 py-2.5 rounded-xl btn-primary font-semibold text-sm flex items-center gap-1.5 min-h-[42px] disabled:opacity-50 cursor-pointer"
                    >
                      <span className="hidden sm:inline">Send</span>
                      <ArrowUp className="w-4 h-4" />
                    </button>
                  </form>
                </section>
              )}
            </div>

            {/* Sticky Live Cart Rail (Desktop) */}
            <aside className="hidden lg:block lg:col-span-4 sticky top-20">
              <CartPanel
                cart={cart}
                userBudget={user.default_budget}
                userCity={user.city}
                activeOrder={activeOrder}
                onUpdateQty={handleUpdateCartQty}
                onClearCart={handleClearCart}
                onAskPreview={() =>
                  sendMessage("Please preview my current cart order")
                }
                onOpenOrders={() => setActiveTab("orders")}
              />
            </aside>
          </div>
        ) : (
          <OrderTracker
            orders={orders}
            onCancel={handleCancelOrder}
            onAdvance={handleAdvanceOrder}
            advanceAllowed={advanceAllowed}
          />
        )}
      </main>

      {/* Mobile Sticky Bottom Obsidian Cart Bar */}
      {showCartRail ? (
        <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-[#161412] text-white px-4 py-3 flex items-center justify-between shadow-elevated">
          <div>
            <div className="text-[11px] text-stone-300 font-mono">
              {cart.item_count} {cart.item_count === 1 ? "item" : "items"}
            </div>
            <div className="font-mono font-bold text-base tabular-nums">
              {formatInr(cart.total)}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileCartOpen(true)}
            className="px-4 py-2 rounded-xl btn-primary text-xs font-semibold min-h-[38px] cursor-pointer"
          >
            View Cart
          </button>
        </div>
      ) : null}

      {/* Mobile Slide-Up Cart Drawer */}
      {mobileCartOpen ? (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-[#161412]/60 backdrop-blur-xs flex items-end"
          onClick={() => setMobileCartOpen(false)}
        >
          <div
            className="w-full max-h-[85vh] overflow-y-auto bg-[#FAF7F2] rounded-t-2xl p-4 pb-8"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <span className="font-display font-semibold text-base text-[#1C1917]">
                Your Cart
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Close cart drawer"
                className="p-2 rounded-lg bg-white border border-[#E8E0D5] text-[#57534E] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <CartPanel
              cart={cart}
              userBudget={user.default_budget}
              userCity={user.city}
              activeOrder={activeOrder}
              onUpdateQty={handleUpdateCartQty}
              onClearCart={handleClearCart}
              onAskPreview={() => {
                setMobileCartOpen(false);
                sendMessage("Please preview my current cart order");
              }}
              onOpenOrders={() => {
                setMobileCartOpen(false);
                setActiveTab("orders");
              }}
            />
          </div>
        </div>
      ) : null}

      {showProfileModal ? (
        <ProfileMcpModal
          user={user}
          token={token}
          mcpToken={mcpToken}
          onClose={() => setShowProfileModal(false)}
          onUpdated={(u) => {
            setUser(u);
            notify("Safety profile updated", "ok");
          }}
          onNewMcpToken={(t) => {
            localStorage.setItem("twiggy_mcp_token", t);
            setMcpToken(t);
            notify("New MCP token generated", "ok");
          }}
          onLogoutAll={handleLogoutAll}
          onNotify={notify}
        />
      ) : null}

      {showGroupModal ? (
        <GroupOrderModal
          token={token}
          user={user}
          onClose={() => setShowGroupModal(false)}
          onMergedCart={(c) => {
            setCart(c);
            setActiveTab("chat");
            notify("Group picks merged into your Live Cart", "ok");
          }}
          onNotify={notify}
        />
      ) : null}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
