"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { type Subject } from "@/lib/constants";
import { useProfile } from "@/contexts/UserProfileContext";
import { Send, Loader2, ChevronDown, History } from "lucide-react";
import { readStreamEvents } from "@/lib/stream-events";
import MathMarkdown from "@/components/MathMarkdown";
import LogoMark from "@/components/LogoMark";
import UsageCredits from "@/components/dashboard/UsageCredits";
import CitationCard, { type Citation } from "@/components/chat/CitationCard";
import ChatSessions from "@/components/chat/ChatSessions";

interface Message {
  role: "user" | "assistant";
  content: string;
  sources?: Citation[];
}

export default function ChatPage() {
  const router = useRouter();
  const { subjects, profile } = useProfile();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
  const [showSubjects, setShowSubjects] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [showSessions, setShowSessions] = useState(false);
  const [pendingSources, setPendingSources] = useState<Citation[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const activeRequestRef = useRef<AbortController | null>(null);

  const cancelActiveRequest = useCallback(() => {
    const request = activeRequestRef.current;
    activeRequestRef.current = null;
    request?.abort();
  }, []);

  useEffect(() => cancelActiveRequest, [cancelActiveRequest]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleNewChat = useCallback(() => {
    cancelActiveRequest();
    setMessages([]);
    setInput("");
    setSessionId(null);
    setPendingSources([]);
    setStreaming(false);
    setLoading(false);
    router.push("/chat");
  }, [router, cancelActiveRequest]);

  useEffect(() => {
    const subjectId = new URLSearchParams(window.location.search).get(
      "subject",
    );
    if (subjectId)
      setSelectedSubject(
        subjects.find((subject) => subject.id === subjectId) ?? null,
      );
  }, [subjects]);

  async function handleSend() {
    if (!input.trim() || loading || activeRequestRef.current) return;

    const request = new AbortController();
    activeRequestRef.current = request;
    // Abort saves work; identity checks also reject already queued stream events.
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
        throw new Error("طلبات متتالية كثيرة. انتظر شوية وحاول تاني.");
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
        if (data.type === "session" && data.sessionId) {
          setSessionId(data.sessionId);
        } else if (data.type === "sources" && data.sources) {
          currentSources = data.sources;
          setPendingSources(data.sources);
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
          setPendingSources([]);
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
    } catch (error) {
      if (!isCurrentRequest()) return;
      setStreaming(false);
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            error instanceof Error && error.message !== "Failed to get response"
              ? error.message
              : "عذراً، حدث خطأ. حاول مرة تانية.",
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

  return (
    <div className="chat-workspace flex h-full">
      {/* Main chat area — flex column fills entire space */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Sub-header with subject & sessions */}
        <div className="shrink-0 glass border-b border-border z-30">
          <div className="px-4 py-3 flex items-center justify-between">
            <h1 className="font-display font-bold text-lg text-text-primary">
              اسأل دفعة
            </h1>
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
                  <span className="truncate max-w-[120px]">
                    {selectedSubject ? selectedSubject.nameAr : "كل المواد"}
                  </span>
                  <ChevronDown className="h-4 w-4 shrink-0" />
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

        <div className="px-4 pt-3 shrink-0">
          <UsageCredits key={String(loading)} filter="chat" />
        </div>
        {/* Messages — scrollable, fills remaining space */}
        <div className="flex-1 overflow-y-auto px-4 py-6">
          {messages.length === 0 && (
            <div className="text-center py-12 sm:py-20 opacity-0 animate-fade-up">
              <LogoMark size={72} className="mx-auto mb-5 rounded-2xl" />
              <h2 className="text-2xl sm:text-3xl font-display font-extrabold text-text-primary mb-3">
                أي فكرة واقفة معاك؟
              </h2>
              <p className="text-sm sm:text-base text-text-secondary mb-6 sm:mb-8 max-w-md mx-auto px-4">
                اسألني أي سؤال في المنهج وبشرحلك خطوة بخطوة. اختار المادة للحصول
                على إجابات أدق.
              </p>
              <div className="grid sm:grid-cols-2 gap-3 max-w-xl mx-auto px-2">
                {(profile?.academicPath === "sciences"
                  ? [
                      "وضّح قانون كولوم واحسب القوة بين شحنتين",
                      "ما هو الفرق بين التنفس الهوائي واللاهوائي؟",
                      "اشرح تفاعلات الأكسدة والاختزال مع أمثلة",
                      "حل: إذا كان جا(ه) = 0.6 أوجد جتا(ه)",
                    ]
                  : [
                      "اشرح أسباب معركة كرري ونتائجها",
                      "ما هي عوامل التعرية وأثرها على سطح الأرض؟",
                      "وضّح خصائص المدرسة الكلاسيكية في الأدب العربي",
                      "حل المعادلة: س² - 5س + 6 = 0",
                    ]
                ).map((q) => (
                  <button
                    key={q}
                    onClick={() => setInput(q)}
                    className="px-4 py-4 bg-bg-card border border-border rounded-2xl text-right text-xs sm:text-sm text-text-secondary hover:bg-bg-hover hover:border-primary-500/50 transition-colors leading-relaxed"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div
              key={i}
              className={`mb-4 flex ${
                msg.role === "user" ? "justify-start" : "justify-end"
              }`}
            >
              <div className="min-w-0 max-w-[90%] sm:max-w-[85%] md:max-w-[70%]">
                <div
                  className={`rounded-2xl px-4 py-3 ${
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
                    <p className="break-words">{msg.content}</p>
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

        {/* Input — pinned to bottom */}
        <div className="shrink-0 glass border-t border-border px-3 py-2 sm:px-4 sm:py-3">
          <div className="flex gap-2">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) =>
                e.key === "Enter" && !e.shiftKey && handleSend()
              }
              aria-label="سؤالك لدفعة"
              placeholder="اكتب سؤالك هنا..."
              className="flex-1 min-w-0 px-4 py-3 rounded-xl border border-border bg-bg-raised text-text-primary focus:ring-2 focus:ring-primary-500/40 focus:border-primary-600 outline-none placeholder-text-muted text-sm sm:text-base"
              disabled={loading}
            />
            <button
              onClick={handleSend}
              aria-label="إرسال السؤال"
              disabled={loading || !input.trim()}
              className="shrink-0 px-4 py-3 btn-gradient rounded-xl transition-all disabled:opacity-30"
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
        onSelectSession={cancelActiveRequest}
      />
    </div>
  );
}
