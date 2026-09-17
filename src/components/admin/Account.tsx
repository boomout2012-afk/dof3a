"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useAdminIdentity } from "./AdminFrame";
import { AdminPage } from "./shared";
import { createClient } from "@/lib/supabase/client";
import { roleNames } from "@/lib/admin/permissions";
import {
  ActionButton,
  Field,
  fieldClass,
  Notice,
} from "@/components/payments/ui";
export function AdminAccount() {
  const identity = useAdminIdentity();
  const router = useRouter();
  const [name, setName] = useState(identity.name);
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  async function save(kind: string) {
    setBusy(kind);
    setError("");
    setMessage("");
    try {
      const client = createClient();
      if (kind === "name") {
        const result = await client.auth.updateUser({
          data: { full_name: name.trim() },
        });
        if (result.error) throw new Error("تعذّر حفظ الاسم.");
        router.refresh();
      } else {
        if (password !== confirmation)
          throw new Error("كلمتا المرور غير متطابقتين.");
        const signed = await client.auth.signInWithPassword({
          email: identity.email,
          password: current,
        });
        if (signed.error) throw new Error("كلمة المرور الحالية غير صحيحة.");
        const result = await client.auth.updateUser({ password });
        if (result.error)
          throw new Error(
            "تعذّر تغيير كلمة المرور. اختر كلمة قوية أو أعد تسجيل الدخول.",
          );
        setCurrent("");
        setPassword("");
        setConfirmation("");
      }
      setMessage(kind === "name" ? "تم حفظ الاسم." : "تم تغيير كلمة المرور.");
    } catch (c) {
      setError(c instanceof Error ? c.message : "تعذّر الحفظ.");
    } finally {
      setBusy("");
    }
  }
  return (
    <AdminPage
      title="حساب الإدارة"
      description="حدّث اسمك وكلمة المرور من مساحة الإدارة."
    >
      <div className="admin-columns">
        <form
          className="admin-panel space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save("name");
          }}
        >
          <h2>بيانات الحساب</h2>
          <p>
            <bdi>{identity.email}</bdi>
          </p>
          <span className="admin-role">{roleNames[identity.role]}</span>
          <Field label="الاسم المعروض">
            <input
              className={fieldClass}
              required
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <ActionButton busy={busy === "name"} disabled={!!busy} type="submit">
            حفظ الاسم
          </ActionButton>
        </form>
        <form
          className="admin-panel space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save("password");
          }}
        >
          <h2>تغيير كلمة المرور</h2>
          <Field label="كلمة المرور الحالية">
            <input
              type="password"
              autoComplete="current-password"
              className={fieldClass}
              required
              value={current}
              onChange={(e) => setCurrent(e.target.value)}
            />
          </Field>
          <Field label="كلمة المرور الجديدة" hint="12 حرفاً على الأقل.">
            <input
              type="password"
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
              className={fieldClass}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Field label="تأكيد كلمة المرور">
            <input
              type="password"
              autoComplete="new-password"
              required
              className={fieldClass}
              value={confirmation}
              onChange={(e) => setConfirmation(e.target.value)}
            />
          </Field>
          <ActionButton
            busy={busy === "password"}
            disabled={!!busy}
            type="submit"
          >
            تغيير كلمة المرور
          </ActionButton>
        </form>
      </div>
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
    </AdminPage>
  );
}
