"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { MessageCircle, Trash2, Plus, X, Loader2, Clock } from "lucide-react";

interface Session {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  subject_id: string | null;
  subjects: { name_ar: string; name_en: string; icon: string } | null;
}

interface ChatSessionsProps {
  open: boolean;
  onClose: () => void;
  activeSessionId?: string | null;
  onNewChat: () => void;
  onSelectSession?: (sessionId: string) => void;
}

export default function ChatSessions({
  open,
  onClose,
  activeSessionId,
  onNewChat,
  onSelectSession,
}: ChatSessionsProps) {
  const router = useRouter();
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const fetchSessions = useCallback(async () => {
    setLoading(true);
    setLoadError(false);
    try {
      const res = await fetch("/api/chat/sessions");
      if (!res.ok) throw new Error("Could not load conversations");
      {
        const data = await res.json();
        setSessions(data.sessions ?? []);
      }
    } catch (err) {
      setLoadError(true);
      console.error("[ChatSessions] Failed to fetch sessions:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      fetchSessions();
    }
  }, [open, fetchSessions]);

  async function handleDelete(sessionId: string) {
    setDeletingId(sessionId);
    try {
      const res = await fetch(`/api/chat/sessions/${sessionId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setSessions((prev) => prev.filter((s) => s.id !== sessionId));
        // If we deleted the active session, go to new chat
        if (activeSessionId === sessionId) {
          onNewChat();
        }
      }
    } catch (err) {
      console.error("[ChatSessions] Failed to delete session:", err);
    } finally {
      setDeletingId(null);
    }
  }

  function handleSelectSession(sessionId: string) {
    onSelectSession?.(sessionId);
    router.push(`/chat/${sessionId}`);
    onClose();
  }

  function formatDate(dateStr: string): string {
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return "الآن";
    if (diffMins < 60) return `منذ ${diffMins} دقيقة`;
    if (diffHours < 24) return `منذ ${diffHours} ساعة`;
    if (diffDays < 7) return `منذ ${diffDays} يوم`;
    return date.toLocaleDateString("ar-SD");
  }

  const panelContent = (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <h2 className="font-display font-bold text-text-primary">المحادثات</h2>
        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              onNewChat();
              onClose();
            }}
            className="p-2 rounded-lg hover:bg-bg-hover text-text-secondary hover:text-primary-400 transition-colors"
            title="محادثة جديدة"
          >
            <Plus className="h-4 w-4" />
          </button>
          <button
            onClick={onClose}
            className="p-2 rounded-lg hover:bg-bg-hover text-text-secondary hover:text-text-primary transition-colors md:hidden"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Session list */}
      <div className="flex-1 overflow-y-auto">
        {loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-text-muted" />
          </div>
        ) : loadError ? (
          <div role="alert" className="p-4 text-center text-sm">
            <p>تعذّر تحميل المحادثات.</p>
            <button
              onClick={fetchSessions}
              className="mt-3 text-primary-500 underline"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : sessions.length === 0 ? (
          <div className="text-center py-12 px-4">
            <MessageCircle className="h-8 w-8 text-text-muted mx-auto mb-3" />
            <p className="text-sm text-text-muted">لا توجد محادثات سابقة</p>
          </div>
        ) : (
          <div className="py-2">
            {sessions.map((session) => (
              <div
                key={session.id}
                className={`group flex items-start gap-3 px-4 py-3 cursor-pointer transition-colors ${
                  activeSessionId === session.id
                    ? "bg-primary-500/10 border-r-2 border-primary-500"
                    : "hover:bg-bg-hover"
                }`}
                onClick={() => handleSelectSession(session.id)}
              >
                <MessageCircle className="h-4 w-4 text-text-muted mt-1 shrink-0" />
                <div className="flex-1 min-w-0">
                  <p className="text-sm text-text-primary truncate">
                    {session.title}
                  </p>
                  <div className="flex items-center gap-2 mt-1">
                    {session.subjects && (
                      <span className="text-[10px] text-text-muted">
                        {session.subjects.icon} {session.subjects.name_ar}
                      </span>
                    )}
                    <span className="flex items-center gap-1 text-[10px] text-text-muted">
                      <Clock className="h-2.5 w-2.5" />
                      {formatDate(session.updated_at)}
                    </span>
                  </div>
                </div>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(session.id);
                  }}
                  disabled={deletingId === session.id}
                  className="p-1.5 rounded-lg opacity-0 group-hover:opacity-100 hover:bg-bg-card text-text-muted hover:text-red-400 transition-all shrink-0"
                  title="حذف المحادثة"
                >
                  {deletingId === session.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );

  if (!open) return null;

  return (
    <>
      {/* Mobile backdrop + drawer */}
      <div className="md:hidden fixed inset-0 z-50">
        <div
          className="absolute inset-0 bg-black/50 backdrop-blur-sm"
          onClick={onClose}
        />
        <div className="absolute inset-y-0 right-0 w-80 max-w-[85vw] bg-bg-raised border-l border-border animate-fade-in">
          {panelContent}
        </div>
      </div>

      {/* Desktop sidebar panel */}
      <div className="hidden md:block w-72 border-l border-border bg-bg-raised shrink-0 h-full overflow-hidden">
        {panelContent}
      </div>
    </>
  );
}
