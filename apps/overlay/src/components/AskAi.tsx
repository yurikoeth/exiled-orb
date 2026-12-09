import { Fragment, useState, useRef, useEffect, useCallback } from "react";
import type { ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getApiKey, getStore, persistToStore } from "../utils/store";
import { collectGameContext, formatGameContext } from "../utils/game-context";
import { useSettingsStore } from "../stores/settings-store";
import WitchSays from "./WitchSays";
import { Btn, IconBtn, Input, Panel, Switch } from "./ui";

interface ChatSource {
  title: string;
  url: string;
}

interface Message {
  role: "user" | "ai";
  text: string;
  /** Data URL for display; base64 + type for sending. Never persisted. */
  image?: { dataUrl: string; base64: string; mediaType: string };
  sources?: ChatSource[];
  searches?: number;
  error?: boolean;
}

interface SavedChat {
  id: string;
  title: string;
  messages: Message[];
  timestamp: number;
}

interface ChatReply {
  text: string;
  sources: ChatSource[];
  searches: number;
}

/** Messages sent per question (older ones drop off to bound cost). */
const HISTORY_LIMIT = 20;
const MAX_SAVED_CHATS = 20;
const WEB_SEARCH_KEY = "ask_web_search";
const INCLUDE_STATE_KEY = "ask_include_state";

const QUICK_PROMPTS = [
  "What do I do in this zone, and what do I buy in town?",
  "Am I on pace? Where am I losing time?",
  "Which gems should I be linking right now?",
  "Next lab: which ascendancy node?",
];

/** Turn the visible conversation into the Rust `ask_poe_chat` turns. */
export function toTurns(messages: Message[]) {
  const recent = messages.filter((m) => !m.error).slice(-HISTORY_LIMIT);
  const lastUser = recent.map((m) => m.role).lastIndexOf("user");
  return recent.map((m, i) => ({
    role: m.role === "user" ? "user" : "assistant",
    text: m.text,
    // Only the newest screenshot is re-sent; older ones would just cost tokens.
    image:
      m.image && i === lastUser ? { media_type: m.image.mediaType, data: m.image.base64 } : null,
  }));
}

/** Minimal markdown: headings, bullets, **bold**, `code`, links stay text. */
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**"))
      return (
        <strong key={i} style={{ color: "#fff" }}>
          {part.slice(2, -2)}
        </strong>
      );
    if (part.startsWith("`") && part.endsWith("`"))
      return (
        <code key={i} className="px-0.5 rounded" style={{ background: "rgba(255,255,255,0.08)" }}>
          {part.slice(1, -1)}
        </code>
      );
    return <Fragment key={i}>{part}</Fragment>;
  });
}

function Markdown({ text }: { text: string }) {
  return (
    <div className="space-y-1">
      {text.split("\n").map((line, i) => {
        const h = /^#{1,4}\s+(.*)$/.exec(line);
        if (h)
          return (
            <div key={i} className="font-semibold pt-1" style={{ color: "#fff" }}>
              {inline(h[1])}
            </div>
          );
        const li = /^(\s*)(?:[-*]|\d+\.)\s+(.*)$/.exec(line);
        if (li)
          return (
            <div key={i} className="flex gap-1.5" style={{ paddingLeft: li[1].length * 6 }}>
              <span style={{ color: "var(--text-secondary)" }}>•</span>
              <span>{inline(li[2])}</span>
            </div>
          );
        if (!line.trim()) return <div key={i} className="h-1" />;
        return <div key={i}>{inline(line)}</div>;
      })}
    </div>
  );
}

export default function AskAi() {
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [loading, setLoading] = useState(false);
  const [pendingImage, setPendingImage] = useState<Message["image"] | null>(null);
  const [savedChats, setSavedChats] = useState<SavedChat[]>([]);
  const [currentChatId, setCurrentChatId] = useState<string | null>(null);
  const [showChatList, setShowChatList] = useState(false);
  const [webSearch, setWebSearch] = useState(true);
  const [includeState, setIncludeState] = useState(true);
  const [showContext, setShowContext] = useState(false);
  const persona = useSettingsStore((s) => s.settings.ai.witchPersona);
  const scrollRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    getStore()
      .then(async (store) => {
        const chats = await store.get<SavedChat[]>("ai_chats");
        if (chats) setSavedChats(chats);
        const ws = await store.get<boolean>(WEB_SEARCH_KEY);
        if (typeof ws === "boolean") setWebSearch(ws);
        const inc = await store.get<boolean>(INCLUDE_STATE_KEY);
        if (typeof inc === "boolean") setIncludeState(inc);
      })
      .catch((err) => console.error("[ExiledOrb]", err));
  }, []);

  /** Save a chat (explicit message list — state may not have settled yet). */
  const saveChat = async (msgs: Message[], id: string) => {
    if (msgs.length === 0) return;
    const first = msgs.find((m) => m.role === "user")?.text || "Screenshot";
    const title = first.length > 40 ? `${first.slice(0, 40)}...` : first;
    const chat: SavedChat = {
      id,
      title,
      messages: msgs.map((m) => ({ ...m, image: undefined })),
      timestamp: Date.now(),
    };
    setSavedChats((prev) => {
      const next = [chat, ...prev.filter((c) => c.id !== id)].slice(0, MAX_SAVED_CHATS);
      void persistToStore("ai_chats", next);
      return next;
    });
  };

  const loadChat = (chat: SavedChat) => {
    setMessages(chat.messages);
    setCurrentChatId(chat.id);
    setShowChatList(false);
  };

  const newChat = () => {
    setMessages([]);
    setCurrentChatId(null);
    setShowChatList(false);
  };

  const deleteChat = (id: string) => {
    setSavedChats((prev) => {
      const next = prev.filter((c) => c.id !== id);
      void persistToStore("ai_chats", next);
      return next;
    });
    if (currentChatId === id) newChat();
  };

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const handleFile = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const [header, base64] = dataUrl.split(",");
      const mediaType = header.match(/data:(.*?);/)?.[1] || "image/png";
      setPendingImage({ base64, mediaType, dataUrl });
    };
    reader.readAsDataURL(file);
  }, []);

  useEffect(() => {
    const handlePaste = (e: ClipboardEvent) => {
      for (const item of e.clipboardData?.items ?? []) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) handleFile(file);
        }
      }
    };
    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [handleFile]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const file = e.dataTransfer.files[0];
      if (file) handleFile(file);
    },
    [handleFile]
  );

  const ask = async (preset?: string) => {
    const question = (preset ?? input).trim();
    if ((!question && !pendingImage) || loading) return;

    const apiKey = await getApiKey();
    if (!apiKey) {
      setMessages((prev) => [
        ...prev,
        {
          role: "ai",
          error: true,
          text: "No API key set. Add your Claude API key in Settings > AI (get one at console.anthropic.com). Price checks and mod tiers still work without it.",
        },
      ]);
      return;
    }

    const userMsg: Message = { role: "user", text: question, image: pendingImage ?? undefined };
    const convo = [...messages, userMsg];
    setMessages(convo);
    setInput("");
    setPendingImage(null);
    setLoading(true);

    const id = currentChatId ?? `chat-${Date.now()}`;
    setCurrentChatId(id);

    let next: Message[];
    try {
      const reply = await invoke<ChatReply>("ask_poe_chat", {
        apiKey,
        turns: toTurns(convo),
        context: includeState ? formatGameContext(collectGameContext()) : "",
        persona,
        webSearch,
      });
      next = [
        ...convo,
        { role: "ai", text: reply.text, sources: reply.sources, searches: reply.searches },
      ];
    } catch (err) {
      next = [...convo, { role: "ai", text: `Error: ${err}`, error: true }];
    }
    setMessages(next);
    setLoading(false);
    void saveChat(next, id);
  };

  const toggleWeb = (v: boolean) => {
    setWebSearch(v);
    void persistToStore(WEB_SEARCH_KEY, v);
  };
  const toggleState = (v: boolean) => {
    setIncludeState(v);
    void persistToStore(INCLUDE_STATE_KEY, v);
  };
  const togglePersona = (v: boolean) => {
    void useSettingsStore.getState().setAi({ witchPersona: v });
  };

  return (
    <div className="flex flex-col" style={{ height: 460 }}>
      {/* Chat controls */}
      <div className="flex items-center gap-1 mb-1.5">
        <Btn variant="outline" size="sm" onClick={newChat}>
          New
        </Btn>
        <Btn
          variant="gold"
          size="sm"
          active={showChatList}
          onClick={() => setShowChatList(!showChatList)}
        >
          History ({savedChats.length})
        </Btn>
      </div>

      {/* Toggles */}
      <div
        className="flex items-center gap-3 mb-1.5 text-2xs flex-wrap"
        style={{ color: "var(--text-secondary)" }}
      >
        <span
          className="inline-flex items-center gap-1"
          title="Let Claude search patch notes, guides and poedb"
        >
          <Switch checked={webSearch} onChange={toggleWeb} />
          Web
        </span>
        <span
          className="inline-flex items-center gap-1"
          title="Send zone, level, campaign run, build and PoB plan"
        >
          <Switch checked={includeState} onChange={toggleState} />
          Game state
        </span>
        <span className="inline-flex items-center gap-1" title="Answer as the PoE1 Witch">
          <Switch checked={persona} onChange={togglePersona} />
          Witch
        </span>
        {includeState && (
          <button
            className="ml-auto underline hover:text-white"
            onClick={() => setShowContext((v) => !v)}
          >
            {showContext ? "hide" : "what's sent"}
          </button>
        )}
      </div>

      {showContext && includeState && (
        <pre
          className="text-2xs rounded-md border p-2 mb-1.5 whitespace-pre-wrap max-h-32 overflow-y-auto"
          style={{
            background: "rgba(0,0,0,0.35)",
            borderColor: "var(--border-color)",
            color: "var(--text-secondary)",
          }}
        >
          {formatGameContext(collectGameContext())}
        </pre>
      )}

      {/* Chat list */}
      {showChatList && (
        <div className="mb-2 space-y-0.5 max-h-40 overflow-y-auto">
          {savedChats.length === 0 && (
            <div className="text-xs text-center py-2" style={{ color: "var(--text-secondary)" }}>
              No saved chats
            </div>
          )}
          {savedChats.map((chat) => (
            <div
              key={chat.id}
              className="flex items-center justify-between rounded-md border px-2 py-1 cursor-pointer hover:bg-white/6"
              style={{
                background:
                  currentChatId === chat.id ? "rgba(255,255,255,0.06)" : "rgba(255,255,255,0.02)",
                borderColor:
                  currentChatId === chat.id ? "var(--border-strong)" : "var(--border-color)",
              }}
              onClick={() => loadChat(chat)}
            >
              <div className="min-w-0">
                <div className="text-xs truncate" style={{ color: "var(--text-primary)" }}>
                  {chat.title}
                </div>
                <div className="text-2xs" style={{ color: "var(--text-secondary)" }}>
                  {chat.messages.length} messages — {new Date(chat.timestamp).toLocaleDateString()}
                </div>
              </div>
              <IconBtn
                variant="text"
                className="shrink-0 ml-1"
                onClick={(e) => {
                  e.stopPropagation();
                  deleteChat(chat.id);
                }}
                title="Delete chat"
              >
                ✕
              </IconBtn>
            </div>
          ))}
        </div>
      )}

      {/* Messages */}
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto space-y-2 mb-2"
        style={{ minHeight: 0 }}
      >
        {messages.length === 0 && (
          <div className="py-3 px-1 space-y-1">
            <div className="text-xs text-center pb-1" style={{ color: "var(--text-secondary)" }}>
              Builds, gems, vendors, labs, patch changes, pace. It sees your zone, run and build.
            </div>
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                onClick={() => ask(p)}
                className="block w-full text-left text-xs rounded-md border px-2 py-1 hover:bg-white/5"
                style={{ borderColor: "var(--border-color)", color: "var(--text-primary)" }}
              >
                {p}
              </button>
            ))}
          </div>
        )}

        {messages.map((msg, i) =>
          msg.role === "user" ? (
            <div
              key={i}
              className="rounded-lg border px-3 py-2 ml-8"
              style={{
                background: "rgba(255,255,255,0.05)",
                borderColor: "rgba(255,255,255,0.08)",
              }}
            >
              {msg.image && (
                <img
                  src={msg.image.dataUrl}
                  alt=""
                  className="max-h-32 rounded mb-1 object-contain"
                />
              )}
              <div className="text-xs whitespace-pre-wrap" style={{ color: "var(--text-primary)" }}>
                {msg.text}
              </div>
            </div>
          ) : (
            <Answer key={i} persona={persona}>
              {msg.error ? (
                <div style={{ color: "var(--danger-deadly)" }}>{msg.text}</div>
              ) : (
                <Markdown text={msg.text} />
              )}
              {msg.sources && msg.sources.length > 0 && (
                <div
                  className="mt-2 pt-1 border-t text-2xs space-y-0.5"
                  style={{ borderColor: "var(--border-color)" }}
                >
                  {msg.sources.slice(0, 6).map((s) => (
                    <a
                      key={s.url}
                      href={s.url}
                      onClick={(e) => {
                        // The webview can't open new windows; hand the URL to the OS.
                        e.preventDefault();
                        void invoke("plugin:opener|open_url", { url: s.url }).catch((err) =>
                          console.error("[ExiledOrb] open url failed:", err)
                        );
                      }}
                      className="block truncate underline hover:text-white"
                      style={{ color: "var(--text-secondary)" }}
                      title={s.url}
                    >
                      {s.title}
                    </a>
                  ))}
                </div>
              )}
            </Answer>
          )
        )}

        {loading && (
          <div className="text-xs text-center py-2" style={{ color: "var(--text-secondary)" }}>
            {webSearch ? "Thinking (may search the web)…" : "Thinking…"}
          </div>
        )}
      </div>

      {pendingImage && (
        <div className="flex items-center gap-2 mb-1">
          <img src={pendingImage.dataUrl} alt="" className="h-10 rounded object-contain" />
          <IconBtn onClick={() => setPendingImage(null)} title="Remove image">
            ✕
          </IconBtn>
        </div>
      )}

      {/* Input */}
      <div className="flex gap-1.5" onDrop={handleDrop} onDragOver={(e) => e.preventDefault()}>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
        />
        <Btn
          variant={pendingImage ? "gold" : "outline"}
          active={!!pendingImage}
          size="sm"
          className="w-7 px-0"
          onClick={() => fileInputRef.current?.click()}
          title="Upload image (or paste/drop)"
        >
          📎
        </Btn>
        <Input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && ask()}
          placeholder={pendingImage ? "Ask about this image…" : "Ask about PoE… (paste images too)"}
          className="flex-1"
          disabled={loading}
        />
        <Btn
          variant="gold"
          size="sm"
          className="px-3"
          onClick={() => ask()}
          disabled={loading || (!input.trim() && !pendingImage)}
        >
          Ask
        </Btn>
      </div>
    </div>
  );
}

/** Witch portrait card with the persona on; a plain panel otherwise. */
function Answer({ persona, children }: { persona: boolean; children: ReactNode }) {
  if (persona) return <WitchSays>{children}</WitchSays>;
  return (
    <Panel className="px-3 py-2">
      <div className="text-xs" style={{ color: "var(--text-primary)", lineHeight: 1.6 }}>
        {children}
      </div>
    </Panel>
  );
}
