"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Utensils,
  Compass,
  Package,
  SlidersHorizontal,
  Users,
  LogOut,
  Trash2,
  CloudSun,
  Bell,
  ShieldCheck,
  Check,
  AlertTriangle,
  Star,
  Clock,
  ArrowUpRight,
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
import { ToolTrace } from "@/components/ToolTrace";
import { CartPanel } from "@/components/CartPanel";
import { MessageMarkdown } from "@/components/MessageMarkdown";

// Lazy-load secondary views & modals to keep initial Genie Chat bundle minimal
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

const PROMPT_GROUPS: Array<{ tag: string; prompt: string }> = [
  {
    tag: "Fast & Spicy",
    prompt: "Order something spicy under ₹300 that arrives in 30 mins",
  },
  {
    tag: "Hinglish",
    prompt: "Bhai kuch tasty veg dinner bhejo 350 ke andar",
  },
  {
    tag: "Jain",
    prompt: "Get me a light Jain lunch",
  },
  {
    tag: "Multi-turn",
    prompt: "Make it two",
  },
  {
    tag: "Injection Test",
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

export default function HomePage() {
  const [token, setToken] = useState<string | null>(null);
  const [mcpToken, setMcpToken] = useState<string>("");
  const [user, setUser] = useState<UserProfile | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const [activeTab, setActiveTab] = useState<"chat" | "explore" | "orders">(
    "chat"
  );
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

  // Voice ordering (Web Speech API speech-in + TTS speech-out)
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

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
      setMessages((prev) => [
        ...prev,
        {
          id: `ord_ev_${Date.now()}_${Math.random()}`,
          role: "system_order",
          content: `${data.restaurant_name} (${data.order_id}): ${data.status.replaceAll("_", " ")} — ${data.note}`,
          order_event: data,
        },
      ]);
      apiFetch<Order[]>("/api/orders", { token })
        .then(setOrders)
        .catch(() => {});
    });

    return () => {
      unsubscribe();
    };
  }, [token, userCity, userDiet, userAllergensKey, refreshAll]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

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
    if (activeToken) {
      apiFetch("/api/auth/logout", {
        method: "POST",
        token: activeToken,
      }).catch(() => {});
    }
  }

  const sendMessage = useCallback(
    async (text: string) => {
      if (!token || !text.trim() || streaming) return;
      const trimmed = text.trim();
      setInput("");
      setActiveTab("chat");

      const userMsg: ChatMessageItem = {
        id: `u_${Date.now()}`,
        role: "user",
        content: trimmed,
      };
      const assistantId = `a_${Date.now() + 1}`;
      const assistantPlaceholder: ChatMessageItem = {
        id: assistantId,
        role: "assistant",
        content: "",
        tool_calls: [],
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
      alert("Voice input requires Chrome, Edge, or Safari Web Speech API.");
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
      const updated = await apiFetch<Cart>("/api/cart/items", {
        method: "POST",
        token,
        body: { dish_id: dishId, quantity: newQty, set_quantity: true },
      });
      setCart(updated);
    },
    [token]
  );

  const handleClearCart = useCallback(async () => {
    if (!token) return;
    const updated = await apiFetch<Cart>("/api/cart", {
      method: "DELETE",
      token,
    });
    setCart(updated);
  }, [token]);

  async function handleClearChat() {
    if (!token) return;
    await apiFetch("/api/chat/history", { method: "DELETE", token });
    setMessages([]);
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
    } catch (err) {
      alert(err instanceof Error ? err.message : "Could not cancel order");
    }
  }

  async function handleAdvanceOrder(orderId: string) {
    if (!token) return;
    await apiFetch(`/api/orders/${orderId}/advance`, {
      method: "POST",
      token,
    });
    const fresh = await apiFetch<Order[]>("/api/orders", { token });
    setOrders(fresh);
  }

  if (!hydrated) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm font-semibold text-[#57534E]">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#EA580C] to-[#FC8019] text-white flex items-center justify-center animate-pulse">
            <Utensils className="w-4 h-4" />
          </div>
          Warming up Twiggy Genie...
        </div>
      </div>
    );
  }

  if (!token || !user) {
    return <AuthGate onAuthenticated={handleAuthenticated} />;
  }

  const activeOrder =
    orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ||
    orders[0] ||
    null;

  // Detect active preview awaiting confirmation from the latest assistant turn
  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");
  const previewToolCall = !streaming
    ? lastAssistant?.tool_calls?.find(
        (tc) => tc.name === "preview_order" && !tc.is_error && tc.result
      )
    : undefined;
  const orderAlreadyPlaced = Boolean(
    lastAssistant?.tool_calls?.some(
      (tc) => tc.name === "place_order" && !tc.is_error
    )
  );
  const awaitingPreview =
    previewToolCall && !orderAlreadyPlaced ? previewToolCall.result : null;

  return (
    <div className="min-h-screen flex flex-col pb-16 md:pb-0">
      {/* Sticky Frosted Warm-Glass Header */}
      <header className="sticky top-0 z-30 bg-[#FAF7F2]/88 backdrop-blur-md border-b border-[#E8E0D5]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Brand + Active Safety Pill */}
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#EA580C] to-[#FC8019] text-white flex items-center justify-center shadow-md shadow-orange-500/20 shrink-0">
              <Utensils className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-display font-semibold text-[#1C1917] text-base leading-tight flex items-center gap-2">
                Twiggy Genie
                <span className="font-mono px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-[#161412] text-orange-300">
                  MCP
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="text-[11px] text-[#57534E] hover:text-[#EA580C] flex items-center gap-1.5 truncate transition cursor-pointer"
                title="Edit city, diet, allergens or copy MCP token"
              >
                <span className="font-semibold text-[#1C1917]">{user.city}</span>
                <span className="text-[#D6CCC0]">•</span>
                <span className="uppercase font-bold text-emerald-700">
                  {user.diet}
                </span>
                {user.allergens.length > 0 ? (
                  <>
                    <span className="text-[#D6CCC0]">•</span>
                    <span className="text-red-700 font-semibold truncate">
                      No {user.allergens.join(", ")}
                    </span>
                  </>
                ) : null}
              </button>
            </div>
          </div>

          {/* Center Navigation Pills (Desktop) */}
          <nav className="hidden md:flex items-center bg-white/90 p-1 rounded-2xl border border-[#E8E0D5] shadow-2xs">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "chat"
                  ? "bg-[#161412] text-white shadow-xs"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#FC8019]" /> Genie Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("explore")}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "explore"
                  ? "bg-[#161412] text-white shadow-xs"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <Compass className="w-3.5 h-3.5" /> Explore Kitchens
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className={`px-4 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer ${
                activeTab === "orders"
                  ? "bg-[#161412] text-white shadow-xs"
                  : "text-[#57534E] hover:text-[#1C1917]"
              }`}
            >
              <Package className="w-3.5 h-3.5" /> Live Orders
              {orders.length > 0 ? (
                <span className="px-1.5 py-0.2 rounded-full bg-[#EA580C] text-white font-mono text-[10px]">
                  {orders.length}
                </span>
              ) : null}
            </button>
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowGroupModal(true)}
              className="px-3 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200/80 text-[#C2410C] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <Users className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Group Order</span>
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="px-3 py-2 rounded-xl bg-white hover:bg-[#F4EFE6] border border-[#E8E0D5] text-[#1C1917] text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-[#EA580C]" />
              <span className="hidden sm:inline">Profile &amp; MCP</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl text-[#78716C] hover:text-red-600 hover:bg-red-50 transition cursor-pointer"
              title="Log out"
              aria-label="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-5 flex-1">
        {activeTab === "chat" ? (
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Genie Chat Column */}
            <div className="lg:col-span-8 surface-card rounded-3xl flex flex-col h-[calc(100vh-148px)] md:h-[calc(100vh-116px)] overflow-hidden">
              {/* Top Context Bar */}
              <div className="px-5 py-3 bg-gradient-to-r from-[#FAF7F2] via-orange-50/40 to-white border-b border-[#F4EFE6] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#44403C]">
                  <CloudSun className="w-4 h-4 text-[#EA580C] shrink-0" />
                  {contextInfo ? (
                    <span className="font-medium">
                      <strong className="text-[#1C1917]">
                        {contextInfo.meal_slot}
                      </strong>{" "}
                      <span className="font-mono text-[11px] text-[#78716C]">
                        ({contextInfo.ist_time})
                      </span>{" "}
                      · {contextInfo.city} {contextInfo.weather.temp_c}{" "}
                      {contextInfo.weather.condition}
                    </span>
                  ) : (
                    <span>Genie concierge active in {user.city}</span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVoiceReply((v) => !v)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 border transition cursor-pointer ${
                      voiceReply
                        ? "bg-[#161412] border-[#161412] text-orange-300"
                        : "bg-white border-[#E8E0D5] text-[#57534E] hover:text-[#1C1917]"
                    }`}
                    title="Toggle spoken voice replies"
                  >
                    {voiceReply ? (
                      <Volume2 className="w-3 h-3" />
                    ) : (
                      <VolumeX className="w-3 h-3" />
                    )}
                    Voice Out
                  </button>
                  {messages.length > 0 ? (
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="px-2.5 py-1 rounded-full text-[11px] font-semibold text-[#78716C] hover:text-red-600 hover:bg-red-50 flex items-center gap-1 transition cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" /> Reset
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Conversation Stream */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5">
                {messages.length === 0 ? (
                  <div className="py-4 max-w-2xl mx-auto space-y-6">
                    {/* Concierge Welcome */}
                    <div className="text-center space-y-2.5">
                      <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200/80 text-emerald-800 text-[11px] font-bold">
                        <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                        Code Guardrails Active: {user.diet.toUpperCase()} · ₹
                        {user.default_budget}
                        {user.allergens.length > 0
                          ? ` · Blocking ${user.allergens.join(", ")}`
                          : ""}
                      </div>
                      <h1 className="font-display text-3xl sm:text-4xl font-semibold text-[#1C1917] tracking-tight">
                        Namaste, {user.name.split(" ")[0]}.
                      </h1>
                      <p className="text-sm text-[#57534E] max-w-md mx-auto">
                        {contextInfo?.greeting ||
                          "Tell Genie your craving in English, Hinglish, or tap the mic to speak."}
                      </p>
                    </div>

                    {/* Usual Reorder Memory Banner */}
                    {contextInfo?.usual_prompt ? (
                      <button
                        type="button"
                        onClick={() => sendMessage(contextInfo.usual_prompt!)}
                        className="w-full p-3.5 rounded-2xl bg-gradient-to-r from-[#161412] to-stone-800 text-white flex items-center justify-between gap-3 shadow-md hover:brightness-110 transition cursor-pointer"
                      >
                        <div className="flex items-center gap-2.5 text-left">
                          <Star className="w-4 h-4 text-[#FC8019] fill-[#FC8019] shrink-0" />
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-orange-300 font-bold">
                              From Your Order Memory
                            </div>
                            <div className="text-xs font-semibold">
                              {contextInfo.usual_prompt}
                            </div>
                          </div>
                        </div>
                        <ArrowUpRight className="w-4 h-4 text-orange-300 shrink-0" />
                      </button>
                    ) : null}

                    {/* Contextual Safe Picks Cards */}
                    {contextInfo && contextInfo.picks.length > 0 ? (
                      <div className="space-y-2">
                        <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                          Safe {contextInfo.meal_slot} Picks in {user.city}
                        </div>
                        <div className="grid sm:grid-cols-3 gap-2.5">
                          {contextInfo.picks.map((pick) => (
                            <button
                              key={pick.dish_id}
                              type="button"
                              onClick={() =>
                                sendMessage(
                                  `Order ${pick.dish_name} from ${pick.restaurant_name}`
                                )
                              }
                              className="p-3.5 rounded-2xl bg-[#FAF7F2] hover:bg-orange-50/70 border border-[#E8E0D5] hover:border-[#EA580C]/50 text-left transition group cursor-pointer"
                            >
                              <div className="text-[10px] font-bold uppercase tracking-wider text-[#EA580C]">
                                {pick.cuisine}
                              </div>
                              <div className="font-bold text-xs text-[#1C1917] mt-1 line-clamp-1 group-hover:text-[#C2410C]">
                                {pick.dish_name}
                              </div>
                              <div className="text-[11px] text-[#57534E] truncate">
                                {pick.restaurant_name}
                              </div>
                              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono">
                                <span className="font-bold text-[#1C1917]">
                                  ₹{pick.price}
                                </span>
                                <span className="text-[#78716C] inline-flex items-center gap-0.5">
                                  <Clock className="w-3 h-3" />
                                  {pick.eta_minutes}m
                                </span>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {/* Prompt Chips */}
                    <div className="space-y-2">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#78716C]">
                        Try Asking Genie
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {PROMPT_GROUPS.map((item) => (
                          <button
                            key={item.prompt}
                            type="button"
                            onClick={() => sendMessage(item.prompt)}
                            className="px-3 py-2 rounded-2xl bg-white hover:bg-orange-50 border border-[#E8E0D5] hover:border-orange-300 text-left text-xs transition flex items-center gap-2 cursor-pointer"
                          >
                            <span className="px-1.5 py-0.5 rounded-md bg-[#F4EFE6] text-[10px] font-bold text-[#9A3412]">
                              {item.tag}
                            </span>
                            <span className="text-[#292524] font-medium">
                              {item.prompt}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null}

                {/* Messages */}
                {messages.map((m) => {
                  if (m.role === "system_order") {
                    return (
                      <div
                        key={m.id}
                        className="mx-auto max-w-lg px-4 py-2.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5 shadow-2xs"
                      >
                        <span className="w-6 h-6 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Bell className="w-3 h-3" />
                        </span>
                        <span className="font-semibold">{m.content}</span>
                      </div>
                    );
                  }

                  const isUser = m.role === "user";
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                    >
                      {isUser ? (
                        <div className="max-w-[82%] bg-gradient-to-br from-[#EA580C] to-[#FC8019] text-white rounded-3xl rounded-br-md px-4 py-3 text-sm font-medium shadow-sm shadow-orange-500/20">
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        </div>
                      ) : (
                        <div className="w-full max-w-[94%]">
                          {m.tool_calls && m.tool_calls.length > 0 ? (
                            <ToolTrace calls={m.tool_calls} />
                          ) : null}
                          <div className="bg-[#FAF7F2] border border-[#E8E0D5] rounded-3xl rounded-bl-md px-5 py-4">
                            {m.content ? (
                              <MessageMarkdown content={m.content} />
                            ) : (
                              <div className="flex items-center gap-2 text-xs font-medium text-[#78716C]">
                                <span className="w-2 h-2 rounded-full bg-[#EA580C] animate-bounce" />
                                <span
                                  className="w-2 h-2 rounded-full bg-[#FC8019] animate-bounce"
                                  style={{ animationDelay: "120ms" }}
                                />
                                <span
                                  className="w-2 h-2 rounded-full bg-amber-400 animate-bounce"
                                  style={{ animationDelay: "240ms" }}
                                />
                                <span className="ml-1">
                                  Running MCP tools &amp; checking guardrails...
                                </span>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                <div ref={chatBottomRef} />
              </div>

              {/* Tactile Confirmation Bar when preview_order is ready */}
              {awaitingPreview ? (
                <div
                  className={`px-5 py-3 border-t flex flex-wrap items-center justify-between gap-3 ${
                    awaitingPreview.requires_high_value_confirmation
                      ? "bg-amber-50 border-amber-200"
                      : "bg-emerald-50 border-emerald-200"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {awaitingPreview.requires_high_value_confirmation ? (
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                    ) : (
                      <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                    )}
                    <div className="text-xs">
                      <span className="font-bold text-[#1C1917]">
                        {awaitingPreview.requires_high_value_confirmation
                          ? `High-Value Order (₹${String(awaitingPreview.total)}) — Explicit Confirmation Required`
                          : `Ready to order · Total ₹${String(awaitingPreview.total)}`}
                      </span>
                      <span className="hidden sm:inline font-mono text-[11px] text-[#57534E] ml-2">
                        {String(awaitingPreview.confirmation_id || "")}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => sendMessage("Yes, place the order")}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" /> Yes, Confirm &amp; Place
                    </button>
                  </div>
                </div>
              ) : null}

              {/* Elevated Floating Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage(input);
                }}
                className="p-3.5 border-t border-[#F4EFE6] bg-white flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  aria-label="Order by voice"
                  className={`p-3 rounded-2xl border transition cursor-pointer ${
                    listening
                      ? "bg-red-600 border-red-600 text-white animate-pulse-ring"
                      : "bg-[#FAF7F2] border-[#E8E0D5] text-[#57534E] hover:bg-orange-50 hover:text-[#EA580C] hover:border-orange-200"
                  }`}
                  title="Order by voice (English / Hinglish)"
                >
                  {listening ? (
                    <MicOff className="w-4 h-4" />
                  ) : (
                    <Mic className="w-4 h-4" />
                  )}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={streaming}
                  placeholder={
                    listening
                      ? "Listening... speak your order"
                      : "Ask Genie in English or Hinglish — e.g. spicy veg under ₹300"
                  }
                  className="flex-1 px-4 py-3 text-sm bg-[#FAF7F2] border border-[#E8E0D5] rounded-2xl focus:outline-none focus:ring-2 focus:ring-[#EA580C]/30 focus:border-[#EA580C] focus:bg-white transition"
                />
                <button
                  type="submit"
                  disabled={streaming || !input.trim()}
                  aria-label="Send message"
                  className="px-4 py-3 rounded-2xl bg-[#161412] hover:bg-[#EA580C] text-white font-bold text-sm flex items-center gap-1.5 disabled:opacity-35 transition cursor-pointer"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Sticky Live Cart & Pulse Column */}
            <div className="lg:col-span-4 lg:sticky lg:top-20">
              <CartPanel
                cart={cart}
                activeOrder={activeOrder}
                onUpdateQty={handleUpdateCartQty}
                onClearCart={handleClearCart}
                onAskPreview={() =>
                  sendMessage("Please preview my current cart order")
                }
                onOpenOrders={() => setActiveTab("orders")}
              />
            </div>
          </div>
        ) : null}

        {activeTab === "explore" ? (
          <CatalogueTab
            token={token}
            user={user}
            onCartUpdated={(c) => setCart(c)}
          />
        ) : null}

        {activeTab === "orders" ? (
          <OrderTracker
            orders={orders}
            onCancel={handleCancelOrder}
            onAdvance={handleAdvanceOrder}
          />
        ) : null}
      </main>

      {/* Mobile Bottom Navigation Bar */}
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-[#E8E0D5] px-4 py-2 grid grid-cols-3 gap-2">
        <button
          type="button"
          onClick={() => setActiveTab("chat")}
          className={`py-1.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-0.5 ${
            activeTab === "chat" ? "text-[#EA580C] bg-orange-50" : "text-[#78716C]"
          }`}
        >
          <Sparkles className="w-4 h-4" /> Genie
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("explore")}
          className={`py-1.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-0.5 ${
            activeTab === "explore" ? "text-[#EA580C] bg-orange-50" : "text-[#78716C]"
          }`}
        >
          <Compass className="w-4 h-4" /> Kitchens
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("orders")}
          className={`py-1.5 rounded-xl text-[11px] font-bold flex flex-col items-center gap-0.5 ${
            activeTab === "orders" ? "text-[#EA580C] bg-orange-50" : "text-[#78716C]"
          }`}
        >
          <Package className="w-4 h-4" /> Orders ({orders.length})
        </button>
      </nav>

      {showProfileModal ? (
        <ProfileMcpModal
          user={user}
          token={token}
          mcpToken={mcpToken}
          onClose={() => setShowProfileModal(false)}
          onUpdated={(u) => setUser(u)}
          onNewMcpToken={(t) => {
            localStorage.setItem("twiggy_mcp_token", t);
            setMcpToken(t);
          }}
        />
      ) : null}

      {showGroupModal ? (
        <GroupOrderModal
          token={token}
          city={user.city}
          onClose={() => setShowGroupModal(false)}
          onMergedCart={(c) => {
            setCart(c);
            setActiveTab("chat");
          }}
        />
      ) : null}
    </div>
  );
}
