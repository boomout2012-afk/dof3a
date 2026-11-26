"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter, useParams } from "next/navigation";
import { type Subject } from "@/lib/constants";
import { useProfile } from "@/contexts/UserProfileContext";
import {
  Send,
  Loader2,
  GraduationCap,
  ChevronDown,
  History,
  ArrowRight,
} from "lucide-react";
import { readStreamEvents } from "@/lib/stream-events";
import MathMarkdown from "@/components/MathMarkdown";
import CitationCard, { type Citation } from "@/components/chat/CitationCard";
import ChatSessions from "@/components/chat/ChatSessions";

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: Citation[];
}

interface SessionData {
  id: string;
  title: string;
  subject_id: string | null;
  subjects: { name_en: string } | null;
  created_at: string;
  updated_at: string;
}

export default function ChatSessionPage() {
  const router = useRouter();
  const params = useParams();
  const sessionId = params.sessionId as string;

  const [session, setSession] = useState<SessionData | null>(null);
  const { subjects } = useProfile();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingSession, setLoadingSession] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [showSubjects, setShowSubjects] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [showSessions, setShowSessions] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  const cancelActiveRequest = useCallback(() => {
    const request = activeRequestRef.current;
    activeRequestRef.current = null;
    request?.abort();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Load session messages
  useEffect(() => {
    cancelActiveRequest();
    setSession(null);
    setMessages([]);
    setInput("");
    setLoading(false);
    setStreaming(false);
    setSelectedSubject(null);
    const controller = new AbortController();
    async function loadSession() {
      setLoadingSession(true);
      setLoadError(null);
      try {
        const res = await fetch(`/api/chat/sessions/${sessionId}`, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) {
          await res.body?.cancel().catch(() => {});
          return;
        }
        if (!res.ok) {
          if (res.status === 404) {
            setLoadError("المحادثة غير موجودة");
          } else {
            setLoadError("فشل تحميل المحادثة");
          }
          return;
        }
        const data = await res.json();
        if (controller.signal.aborted) return;
        setSession(data.session);

        // Map DB messages to our Message type
        const loadedMessages: Message[] = (data.messages ?? []).map(
          (msg: {
            role: "user" | "assistant";
            content: string;
            sources?: Citation[];
          }) => ({
            role: msg.role,
            content: msg.content,
            sources: msg.sources,
          }),
        );
        setMessages(loadedMessages);
      } catch (err) {
        if (controller.signal.aborted) return;
        console.error("[ChatSessionPage] Failed to load session:", err);
        setLoadError("فشل تحميل المحادثة");
      } finally {
        if (!controller.signal.aborted) setLoadingSession(false);
      }
    }

    if (sessionId) {
      loadSession();
    }
    return () => {
      controller.abort();
      cancelActiveRequest();
    };
  }, [sessionId, cancelActiveRequest]);

  useEffect(() => {
    setSelectedSubject(
      subjects.find(
        (subject) => subject.nameEn === session?.subjects?.name_en,
      ) ?? null,
    );
  }, [subjects, session]);

  const handleNewChat = useCallback(() => {
    cancelActiveRequest();
    router.push("/chat");
  }, [router, cancelActiveRequest]);

  async function handleSend() {
    if (!input.trim() || loading || loadingSession || session?.id !== sessionId || activeRequestRef.current) return;

    const request = new AbortController();
    activeRequestRef.current = request;
    const isCurrentRequest = () => activeRequestRef.current === request && !request.signal.aborted;

    const userMessage = input.trim();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: userMessage }]);
    setLoading(true);

    try {
      const response = await fetch("/api/chat", {
        method: "POST",
        signal: request.signal,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage,
          subjectId: selectedSubject?.id,
          chatHistory: messages.slice(-6),
          sessionId,
        }),
      });

      if (!isCurrentRequest()) {
        await response.body?.cancel().catch(() => {});
        return;
      }

      if (response.status === 429) {
        const issue = await response.json();
        if (!isCurrentRequest()) return;
        if (issue.error === "daily_limit_reached") {
          router.push("/limit-reached?feature=chat");
          return;
        }
      }
      if (!response.ok) throw new Error("Failed to get response");

      if (!response.body) throw new Error("تعذّر تحميل الرد. حاول مرة تانية.");
      let completed = false;
      let assistantMessage = "";
      let currentSources: Citation[] = [];

      setMessages((prev) => [...prev, { role: "assistant", content: "" }]);
      setStreaming(true);

      for await (const data of readStreamEvents<{
        type: string;
        text: string;
        sessionId: string;
        sources: Citation[];
        success: boolean;
      }>(response.body)) {
        if (!isCurrentRequest()) return;
        if (data.type === "error")
          throw new Error("انقطع الرد. حاول مرة تانية.");
        if (data.type === "done") completed = true;
        if (data.type === "persist" && !data.success)
          throw new Error(
            "الرد ظاهر هنا، لكن تعذّر حفظ المحادثة. حاول لاحقاً.",
          );
        if (data.type === "sources" && data.sources) {
          currentSources = data.sources;
        } else if (data.type === "text") {
          assistantMessage += data.text;
          setMessages((prev) => {
            const updated = [...prev];
            updated[updated.length - 1] = {
              role: "assistant",
              content: assistantMessage,
            };
            return updated;
          });
        } else if (data.type === "done") {
          setMessages((prev) => {
            const updated = [...prev];
            updated[updated.length - 1] = {
              role: "assistant",
              content: assistantMessage,
              sources: currentSources,
            };
            return updated;
          });
        }
      }
      if (!isCurrentRequest()) return;
      if (!completed)
        throw new Error("انقطع الرد قبل اكتماله. حاول مرة تانية.");
      setStreaming(false);

      // Track progress
      fetch("/api/progress", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activityType: "chat",
          subjectId: selectedSubject?.id,
          title: userMessage.slice(0, 50),
        }),
      }).catch(() => {});
    } catch {
      if (!isCurrentRequest()) return;
      setStreaming(false);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: "عذراً، حدث خطأ. حاول مرة تانية.",
        },
      ]);
    } finally {
      if (isCurrentRequest()) {
        activeRequestRef.current = null;
        setLoading(false);
        window.dispatchEvent(new Event("usage-updated"));
      }
    }
  }

  // Loading state
  if (loadingSession || (session && session.id !== sessionId)) {
    return (
      <div className="flex items-center justify-center h-full">
        <Loader2 className="h-8 w-8 animate-spin text-primary-400" />
      </div>
    );
  }

  // Error state
  if (loadError) {
    return (
      <div className="flex flex-col items-center justify-center h-full gap-4">
        <p className="text-text-secondary text-lg">{loadError}</p>
        <button
          onClick={handleNewChat}
          className="flex items-center gap-2 px-4 py-2 bg-primary-500 text-bg rounded-xl hover:bg-primary-400 transition-colors"
        >
          <ArrowRight className="h-4 w-4" />
          محادثة جديدة
        </button>
      </div>
    );
  }

  return (
    <div className="chat-workspace flex h-full">
      {/* Main chat area */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Page sub-header */}
        <div className="shrink-0 glass border-b border-border z-30">
          <div className="px-4 py-3 flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={handleNewChat}
                className="p-1.5 rounded-lg hover:bg-bg-hover text-text-secondary hover:text-text-primary transition-colors shrink-0"
              >
                <ArrowRight className="h-4 w-4" />
              </button>
              <h1 className="font-display font-bold text-lg text-text-primary truncate">
                {session?.title || "محادثة"}
              </h1>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setShowSessions(!showSessions)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border text-sm text-text-secondary hover:bg-bg-hover hover:text-primary-400 transition-colors"
                title="المحادثات السابقة"
              >
                <History className="h-4 w-4" />
                <span className="hidden sm:inline">المحادثات</span>
              </button>
              <div className="relative">
                <button
                  onClick={() => setShowSubjects(!showSubjects)}
                  className="flex items-center gap-2 px-3 py-2 rounded-xl border border-border text-sm text-text-secondary hover:bg-bg-hover transition-colors"
                >
                  <span>
                    {selectedSubject ? selectedSubject.nameAr : "كل المواد"}
                  </span>
                  <ChevronDown className="h-4 w-4" />
                </button>
                {showSubjects && (
                  <div className="absolute left-0 top-full mt-1 bg-bg-card rounded-xl shadow-xl border border-border py-2 w-48 z-50">
                    <button
                      onClick={() => {
                        setSelectedSubject(null);
                        setShowSubjects(false);
                      }}
                      className="w-full text-right px-4 py-2 hover:bg-bg-hover text-sm text-text-secondary"
                    >
                      كل المواد
                    </button>
                    {subjects.map((s) => (
                      <button
                        key={s.id}
                        onClick={() => {
                          setSelectedSubject(s);
                          setShowSubjects(false);
                        }}
                        className="w-full text-right px-4 py-2 hover:bg-bg-hover text-sm text-text-secondary"
                      >
                        {s.icon} {s.nameAr}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`mb-4 flex ${
                msg.role === "user" ? "justify-start" : "justify-end"
              }`}
            >
              <div className="min-w-0 max-w-[85%] md:max-w-[70%]">
                <div
                  className={`rounded-2xl px-5 py-3 ${
                    msg.role === "user"
                      ? "bg-primary-600 text-white rounded-br-sm"
                      : "bg-bg-card border border-border text-text-primary rounded-bl-sm"
                  }`}
                >
                  {msg.role === "assistant" ? (
                    streaming && i === messages.length - 1 ? (
                      <div className="prose prose-sm max-w-none whitespace-pre-wrap break-words">
                        {msg.content}
                      </div>
                    ) : (
                      <MathMarkdown content={msg.content} />
                    )
                  ) : (
                    <p>{msg.content}</p>
                  )}
                </div>
                {msg.role === "assistant" &&
                  msg.sources &&
                  msg.sources.length > 0 && (
                    <CitationCard sources={msg.sources} />
                  )}
              </div>
            </div>
          ))}

          {loading && messages[messages.length - 1]?.role === "user" && (
            <div className="flex justify-end mb-4">
              <div className="bg-bg-card border border-border rounded-2xl px-5 py-4">
                <div className="loading-dots">
                  <span></span>
                  <span></span>
                  <span></span>
                </div>
              </div>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="glass border-t border-border px-4 py-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && !e.shiftKey && handleSend()
              }
              placeholder="اكتب سؤالك هنا..."
              className="flex-1 px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none placeholder-text-muted"
              disabled={loading}
            />
            <button
              onClick={handleSend}
              disabled={loading || !input.trim()}
              className="px-4 py-3 bg-primary-500 text-bg rounded-xl hover:bg-primary-400 transition-all disabled:opacity-30"
            >
              <Send className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>

      {/* Session sidebar */}
      <ChatSessions
        open={showSessions}
        onClose={() => setShowSessions(false)}
        activeSessionId={sessionId}
        onNewChat={handleNewChat}
        onSelectSession={(nextSessionId) => {
          if (nextSessionId !== sessionId) cancelActiveRequest();
        }}
      />
    </div>
  );
}
