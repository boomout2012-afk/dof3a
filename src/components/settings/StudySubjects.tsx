"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, LockKeyhole, Plus, Loader2 } from "lucide-react";
import { useProfile } from "@/contexts/UserProfileContext";
import { getSubjectsForPath } from "@/lib/constants";

export function StudySubjects() {
  const { profile, isAdminPreview } = useProfile();
  const [open, setOpen] = useState(false);
  const [added, setAdded] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const router = useRouter();
  if (!profile) return null;
  const current = profile.selectedSubjects;
  const available = getSubjectsForPath(profile.academicPath);
  async function save() {
    if (!profile || !added.length || busy) return;
    setBusy(true); setError(""); setSaved(false);
    try {
      const response = await fetch("/api/profile/study", { method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ academicPath: profile.academicPath, selectedSubjects: [...new Set([...current, ...added])] }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "تعذّر حفظ المواد.");
      setAdded([]); setOpen(false); setSaved(true); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "تعذّر الاتصال. حاول تاني."); }
    finally { setBusy(false); }
  }
  return <div id="study-subjects" className="space-y-4">
    <div className="flex gap-3 rounded-xl bg-bg-raised p-4"><LockKeyhole size={18} className="mt-1 shrink-0 text-primary-400" /><div><p className="font-bold text-sm">مسارك {profile.academicPath === "sciences" ? "العلمي" : "الأدبي"} ثابت</p><p className="mt-1 text-sm leading-7 text-text-secondary">اخترت مسارك عند البداية. تقدر تضيف مواد من نفس المسار، مع الاحتفاظ بموادك الحالية.</p></div></div>
    {saved && <p role="status" className="text-success text-sm">تمت إضافة المواد لمساحتك.</p>}
    {error && <p role="alert" className="text-error text-sm">{error}</p>}
    {!open ? <button disabled={isAdminPreview} className="subscription-link disabled:opacity-50" onClick={() => setOpen(true)}><Plus size={17} />إضافة مواد من مساري</button> : <>
      <div className="grid gap-2 sm:grid-cols-2">{available.map(subject => {
        const existing = current.includes(subject.id);
        const selected = existing || added.includes(subject.id);
        return <label key={subject.id} className={`flex items-center gap-3 rounded-xl border p-3 text-sm ${selected ? "border-primary-400 bg-primary-500/5" : "border-border"}`}>
          <input type="checkbox" checked={selected} disabled={existing || busy} onChange={() => setAdded(previous => previous.includes(subject.id) ? previous.filter(id => id !== subject.id) : [...previous, subject.id])} className="h-4 w-4 accent-primary-600" />
          <span>{subject.icon} {subject.nameAr}</span>{existing && <span className="ms-auto text-xs text-text-secondary">مضافة</span>}
        </label>;
      })}</div>
      {available.every(subject => current.includes(subject.id)) && <p className="text-sm text-text-secondary">كل مواد مسارك مضافة بالفعل.</p>}
      <div className="flex gap-4"><button className="primary-button disabled:opacity-50" onClick={() => void save()} disabled={!added.length || busy}>{busy ? <Loader2 size={17} className="animate-spin" /> : <Check size={17} />}حفظ المواد الجديدة</button><button className="text-sm text-text-secondary" disabled={busy} onClick={() => { setOpen(false); setAdded([]); setError(""); }}>إلغاء</button></div>
    </>}
  </div>;
}
