"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { clearStudentPreviewPreferences } from "@/lib/profile/student-preview";

const CONFIRM_WORD = "حذف";

export function DeleteAccount() {
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = typed.trim() === CONFIRM_WORD && !busy;

  async function handleDelete() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/account", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: typed.trim() }),
      });
      const body = (await res.json().catch(() => null)) as { message?: string } | null;
      if (!res.ok) {
        setError(body?.message || "تعذّر حذف الحساب الآن. حاول بعد قليل.");
        setBusy(false);
        return;
      }
      try {
        await createClient().auth.signOut({ scope: "local" });
      } catch {
        // The server already cleared the session.
      }
      clearStudentPreviewPreferences();
      window.location.replace("/?account=deleted");
    } catch {
      setError("انقطع الاتصال. تأكد من الإنترنت وحاول تاني.");
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm text-text-secondary hover:text-red-400 hover:bg-red-500/5 transition-all"
      >
        <Trash2 className="h-4 w-4" />
        حذف حسابي
      </button>
    );
  }

  return (
    <div className="rounded-2xl border-2 border-red-500/30 bg-red-500/5 p-5 space-y-4">
      <h3 className="font-display font-bold text-red-400 flex items-center gap-2">
        <AlertTriangle className="h-5 w-5" />
        حذف الحساب نهائياً
      </h3>
      <ul className="list-disc ps-5 space-y-1.5 text-sm text-text-secondary leading-7">
        <li>تُحذف بياناتك ومحادثاتك واختباراتك وملخصاتك وصور إيصالاتك فوراً، ولا يمكن استرجاعها.</li>
        <li>إذا كان عندك اشتراك فعّال، ينتهي مع الحساب ولا يُنقل لحساب آخر.</li>
        <li>
          نحتفظ بسجل الدفع (المبلغ والتاريخ ورقم العملية) بدون اسمك أو بريدك، لأغراض المحاسبة.{" "}
          <Link href="/privacy#retention" className="text-primary-400 underline underline-offset-4">التفاصيل</Link>
        </li>
      </ul>
      <div>
        <label htmlFor={inputId} className="block text-sm font-medium text-text-primary mb-1.5">
          للتأكيد اكتب كلمة <span className="font-bold text-red-400">{CONFIRM_WORD}</span>
        </label>
        <input
          id={inputId}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          autoComplete="off"
          disabled={busy}
          className="w-full px-4 py-3 rounded-xl bg-bg-raised border border-border text-text-primary focus:outline-none focus:border-red-500/50"
        />
      </div>
      {error && <p role="alert" className="text-sm text-red-400 leading-7">{error}</p>}
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => { setOpen(false); setTyped(""); setError(null); }}
          disabled={busy}
          className="px-4 py-3 rounded-xl border-2 border-border text-text-secondary font-medium text-sm hover:bg-bg-hover disabled:opacity-50"
        >
          إلغاء
        </button>
        <button
          type="button"
          onClick={handleDelete}
          disabled={!ready}
          className="px-4 py-3 rounded-xl bg-red-500 text-white font-medium text-sm flex items-center justify-center gap-2 hover:bg-red-600 disabled:opacity-40 disabled:cursor-not-allowed"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          احذف حسابي
        </button>
      </div>
    </div>
  );
}
