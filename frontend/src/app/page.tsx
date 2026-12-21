"use client";

import { useEffect, useRef, useState } from "react";
import {
  Sparkles,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Utensils,
  ShoppingBag,
  Package,
  SlidersHorizontal,
  Users,
  LogOut,
  Trash2,
  CloudSun,
  Bell,
  ShieldCheck,
  Check,
} from "lucide-react";
import { API_BASE, apiFetch, streamGenieChat } from "@/lib/api";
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
import { OrderTracker } from "@/components/OrderTracker";
import { ProfileMcpModal } from "@/components/ProfileMcpModal";
import { GroupOrderModal } from "@/components/GroupOrderModal";
import { CatalogueTab } from "@/components/CatalogueTab";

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

const QUICK_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 mins",
  "Bhai kuch tasty veg dinner bhejo 350 ke andar",
  "Get me a light Jain lunch",
  "Make it two",
  "Swap it for something less spicy",
];

// Minimal Web Speech API typing for voice ordering bonus
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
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

  const [activeTab, setActiveTab] = useState<"chat" | "explore" | "orders">("chat");
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [orders, setOrders] = useState<Order[]>([]);
  const [contextInfo, setContextInfo] = useState<ContextSuggestions | null>(null);

  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);

  // Bonus: Voice ordering (SpeechRecognition + SpeechSynthesis)
  const [listening, setListening] = useState(false);
  const [voiceReply, setVoiceReply] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // Restore persisted session on load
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

  // Load cart, orders, chat history, contextual suggestions & live Order SSE when authenticated
  useEffect(() => {
    if (!token || !user) return;

    refreshAll(token);

    // G3: Live order status updates pushed into the chat via SSE
    const es = new EventSource(
      `${API_BASE}/api/orders/stream?token=${encodeURIComponent(token)}`
    );
    es.addEventListener("order_status", (ev) => {
      try {
        const data = JSON.parse((ev as MessageEvent).data);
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
      } catch {
        // ignore parse errors
      }
    });

    return () => {
      es.close();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, user?.city, user?.diet, user?.allergens.join(",")]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  async function refreshAll(authTok: string) {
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
  }

  function handleAuthenticated(tok: string, mcpTok: string, profile: UserProfile) {
    localStorage.setItem("twiggy_token", tok);
    localStorage.setItem("twiggy_mcp_token", mcpTok);
    setToken(tok);
    setMcpToken(mcpTok);
    setUser(profile);
  }

  function handleLogout() {
    localStorage.removeItem("twiggy_token");
    localStorage.removeItem("twiggy_mcp_token");
    setToken(null);
    setUser(null);
    setMessages([]);
    setCart(EMPTY_CART);
    setOrders([]);
  }

  async function sendMessage(text: string) {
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
          if (voiceReply && fullReply && typeof window !== "undefined" && "speechSynthesis" in window) {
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
              m.id === assistantId
                ? { ...m, content: `⚠️ ${errMsg}` }
                : m
            )
          );
        },
      });
    } finally {
      setStreaming(false);
    }
  }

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

  async function handleUpdateCartQty(dishId: string, newQty: number) {
    if (!token) return;
    const updated = await apiFetch<Cart>("/api/cart/items", {
      method: "POST",
      token,
      body: { dish_id: dishId, quantity: newQty, set_quantity: true },
    });
    setCart(updated);
  }

  async function handleClearCart() {
    if (!token) return;
    const updated = await apiFetch<Cart>("/api/cart", {
      method: "DELETE",
      token,
    });
    setCart(updated);
  }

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
      <div className="min-h-screen flex items-center justify-center text-slate-400 text-sm">
        Loading Twiggy Genie...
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

  // Check if the last assistant message asked for order confirmation
  const lastAssistant = [...messages]
    .reverse()
    .find((m) => m.role === "assistant");
  const awaitingConfirm =
    !streaming &&
    Boolean(
      lastAssistant?.tool_calls?.some(
        (tc) => tc.name === "preview_order" && !tc.is_error
      ) && !lastAssistant?.tool_calls?.some((tc) => tc.name === "place_order" && !tc.is_error)
    );

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-[#fc8019] to-orange-600 text-white flex items-center justify-center shadow-xs">
              <Utensils className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-slate-900 text-sm leading-tight flex items-center gap-1.5">
                Twiggy Genie
                <span className="px-1.5 py-0.5 text-[10px] font-bold rounded bg-orange-100 text-orange-700">
                  MCP
                </span>
              </div>
              <div className="text-[11px] text-slate-500">
                {user.city} ·{" "}
                <span className="uppercase font-semibold text-emerald-700">
                  {user.diet}
                </span>
                {user.allergens.length > 0 && (
                  <span className="text-red-600 font-medium">
                    {" "}
                    · No {user.allergens.join(", ")}
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Center Tabs */}
          <nav className="hidden md:flex items-center bg-slate-100 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab("chat")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === "chat"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#fc8019]" /> Genie Chat
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("explore")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === "explore"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" /> Explore Menu
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("orders")}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 transition ${
                activeTab === "orders"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              <Package className="w-3.5 h-3.5" /> Orders
              {orders.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-orange-100 text-orange-700 text-[10px]">
                  {orders.length}
                </span>
              )}
            </button>
          </nav>

          {/* Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGroupModal(true)}
              className="px-3 py-1.5 rounded-xl bg-orange-50 hover:bg-orange-100 text-orange-700 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Users className="w-3.5 h-3.5" />{" "}
              <span className="hidden sm:inline">Group Order</span>
            </button>
            <button
              type="button"
              onClick={() => setShowProfileModal(true)}
              className="px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />{" "}
              <span className="hidden sm:inline">Profile &amp; MCP</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
              title="Log out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl w-full mx-auto px-4 py-5 flex-1">
        {activeTab === "chat" && (
          <div className="grid lg:grid-cols-12 gap-5 items-start">
            {/* Chat Column */}
            <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-[calc(100vh-120px)] overflow-hidden">
              {/* Context Strip (Time of day + Weather + Preference Memory) */}
              <div className="px-4 py-2.5 bg-gradient-to-r from-orange-50 via-amber-50/60 to-white border-b border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-slate-700">
                  <CloudSun className="w-4 h-4 text-orange-500 shrink-0" />
                  {contextInfo ? (
                    <span>
                      <strong>{contextInfo.meal_slot}</strong> (
                      {contextInfo.ist_time}) · {contextInfo.city}{" "}
                      {contextInfo.weather.temp_c} {contextInfo.weather.condition}
                    </span>
                  ) : (
                    <span>Genie ready in {user.city}</span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setVoiceReply((v) => !v)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 border transition ${
                      voiceReply
                        ? "bg-orange-100 border-orange-300 text-orange-700"
                        : "bg-white border-slate-200 text-slate-500"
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
                  {messages.length > 0 && (
                    <button
                      type="button"
                      onClick={handleClearChat}
                      className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-400 hover:text-red-500 flex items-center gap-1"
                    >
                      <Trash2 className="w-3 h-3" /> Clear
                    </button>
                  )}
                </div>
              </div>

              {/* Message Feed */}
              <div className="flex-1 overflow-y-auto p-4 space-y-4">
                {messages.length === 0 && (
                  <div className="py-8 max-w-xl mx-auto text-center space-y-4">
                    <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-[#fc8019] to-orange-500 text-white flex items-center justify-center shadow-md">
                      <Sparkles className="w-7 h-7" />
                    </div>
                    <div>
                      <h2 className="text-lg font-extrabold text-slate-900">
                        Namaste {user.name.split(" ")[0]}! What are you craving?
                      </h2>
                      <p className="text-xs text-slate-500 mt-1">
                        {contextInfo?.greeting ||
                          "Ask in English, Hinglish, or tap the mic to order by voice."}
                      </p>
                    </div>

                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[11px] font-semibold">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Active Guardrails: {user.diet.toUpperCase()} · Budget ₹
                      {user.default_budget}
                      {user.allergens.length > 0
                        ? ` · Blocking ${user.allergens.join(", ")}`
                        : ""}
                    </div>

                    {contextInfo?.usual_prompt && (
                      <div>
                        <button
                          type="button"
                          onClick={() => sendMessage(contextInfo.usual_prompt!)}
                          className="px-3.5 py-2 rounded-xl bg-orange-50 hover:bg-orange-100 border border-orange-200 text-orange-800 text-xs font-bold transition"
                        >
                          ⭐ {contextInfo.usual_prompt}
                        </button>
                      </div>
                    )}

                    <div className="flex flex-wrap justify-center gap-2 pt-2">
                      {QUICK_PROMPTS.map((q) => (
                        <button
                          key={q}
                          type="button"
                          onClick={() => sendMessage(q)}
                          className="px-3 py-1.5 rounded-full bg-slate-100 hover:bg-orange-50 hover:text-orange-700 text-slate-700 text-xs font-medium transition border border-slate-200/80"
                        >
                          {q}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {messages.map((m) => {
                  if (m.role === "system_order") {
                    return (
                      <div
                        key={m.id}
                        className="mx-auto max-w-md px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-2 shadow-2xs"
                      >
                        <Bell className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                        <span className="font-medium">{m.content}</span>
                      </div>
                    );
                  }

                  const isUser = m.role === "user";
                  return (
                    <div
                      key={m.id}
                      className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[88%] ${
                          isUser
                            ? "bg-[#fc8019] text-white rounded-2xl rounded-br-sm px-4 py-2.5 text-sm shadow-xs"
                            : "w-full max-w-[92%]"
                        }`}
                      >
                        {!isUser && m.tool_calls && m.tool_calls.length > 0 && (
                          <ToolTrace calls={m.tool_calls} />
                        )}
                        {!isUser ? (
                          <div className="bg-slate-50 border border-slate-200/80 rounded-2xl rounded-bl-sm px-4 py-3 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                            {m.content || (
                              <span className="text-slate-400 animate-pulse">
                                Thinking &amp; calling MCP tools...
                              </span>
                            )}
                          </div>
                        ) : (
                          <div className="whitespace-pre-wrap">{m.content}</div>
                        )}
                      </div>
                    </div>
                  );
                })}
                <div ref={chatBottomRef} />
              </div>

              {/* Quick Confirmation Pill */}
              {awaitingConfirm && (
                <div className="px-4 py-2 bg-emerald-50 border-t border-emerald-200 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-emerald-800">
                    Order preview ready — confirm to place your order
                  </span>
                  <button
                    type="button"
                    onClick={() => sendMessage("Yes, place the order")}
                    className="px-3.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 shadow-xs transition"
                  >
                    <Check className="w-3.5 h-3.5" /> Yes, Confirm &amp; Place
                  </button>
                </div>
              )}

              {/* Composer */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage(input);
                }}
                className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
              >
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`p-2.5 rounded-xl border transition ${
                    listening
                      ? "bg-red-500 border-red-500 text-white animate-pulse"
                      : "bg-slate-50 border-slate-200 text-slate-600 hover:bg-orange-50 hover:text-orange-600"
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
                      : "Ask Genie in English or Hinglish... (e.g. spicy veg under ₹300)"
                  }
                  className="flex-1 px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-400 focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={streaming || !input.trim()}
                  className="px-4 py-2.5 rounded-xl bg-[#fc8019] hover:bg-orange-600 text-white font-semibold text-sm flex items-center gap-1.5 disabled:opacity-40 transition"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>

            {/* Live Cart & Active Order Panel */}
            <div className="lg:col-span-4">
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
        )}

        {activeTab === "explore" && (
          <CatalogueTab
            token={token}
            user={user}
            onCartUpdated={(c) => setCart(c)}
          />
        )}

        {activeTab === "orders" && (
          <OrderTracker
            orders={orders}
            onCancel={handleCancelOrder}
            onAdvance={handleAdvanceOrder}
          />
        )}
      </main>

      {showProfileModal && (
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
      )}

      {showGroupModal && (
        <GroupOrderModal
          token={token}
          city={user.city}
          onClose={() => setShowGroupModal(false)}
          onMergedCart={(c) => {
            setCart(c);
            setActiveTab("chat");
          }}
        />
      )}
    </div>
  );
}
