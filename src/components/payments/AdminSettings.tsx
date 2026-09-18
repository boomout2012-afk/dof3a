"use client";

import { useState, type FormEvent } from "react";
import type {
  Bank,
  PaymentBankAccount,
  PaymentPlan,
} from "@/lib/payments/types";
import { bankNames, paymentRequest, money, dateTime } from "./client";
import {
  ActionButton,
  Field,
  fieldClass,
  Notice,
  panelClass,
  StatusBadge,
} from "./ui";

const emptyAccount = (): PaymentBankAccount => ({
  id: "",
  bank: "bok",
  display_name: "",
  account_number: "",
  aliases: [],
  enabled: false,
  auto_accept_enabled: false,
  adapter_config: {
    validated: false,
    version: "bankak-ar-v1",
    referenceMinLength: 1,
    referenceMaxLength: 64,
    referenceType: "digits",
    dateOrder: "DMY",
    currencyPolicy: "explicit",
    allowSuccessIcon: false,
    sharedReferenceValidated: false,
    validationEvidence: "",
  },
});

export function AdminSettings({
  plan,
  accounts,
  refresh,
  mode = "all",
}: {
  mode?: "all" | "plan" | "banks";
  plan: PaymentPlan | null;
  accounts: PaymentBankAccount[];
  refresh: () => Promise<void>;
}) {
  const [draftPlan, setDraftPlan] = useState<PaymentPlan>(
    plan || {
      id: "premium",
      price_minor: null,
      currency: "SDG",
      duration_days: 30,
      limits: { chat: 0, quiz: 0, guide: 0 },
      enabled: false,
    },
  );
  const [account, setAccount] = useState(emptyAccount);
  const [aliases, setAliases] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const adapter = account.adapter_config;
  function patchAdapter(change: Partial<PaymentBankAccount["adapter_config"]>) {
    setAccount({ ...account, adapter_config: { ...adapter, ...change } });
  }
  async function save(event: FormEvent, kind: "plan" | "account") {
    event.preventDefault();
    if (busy) return;
    setBusy(kind);
    setError("");
    setMessage("");
    try {
      if (kind === "plan")
        await paymentRequest(true, {
          action: "save_plan",
          plan: { id: draftPlan.id, price_minor: draftPlan.price_minor, limits: draftPlan.limits, enabled: draftPlan.enabled, currency: "SDG", duration_days: 30 },
        });
      else
        await paymentRequest(true, {
          action: "save_account",
          account: {
            ...account,
            id: account.id || undefined,
            aliases: aliases
              .split(/[,\n]/)
              .map((item) => item.trim())
              .filter(Boolean),
          },
        });
      setMessage("تم حفظ الإعدادات.");
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تعذّر الحفظ.");
    } finally {
      setBusy("");
    }
  }
  return (
    <div className="space-y-6">
      {error && <Notice error>{error}</Notice>}
      {message && <Notice>{message}</Notice>}
      {mode !== "banks" && (
        <form
          onSubmit={(event) => void save(event, "plan")}
          className={`${panelClass} space-y-4`}
        >
          <h2 className="font-display text-lg font-bold text-text-primary">
            خطة دفعة مميز
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="السعر الأساسي بالجنيه السوداني">
              <input
                className={fieldClass}
                type="number"
                min="0.01"
                step="0.01"
                required={draftPlan.enabled}
                value={
                  draftPlan.price_minor == null
                    ? ""
                    : draftPlan.price_minor / 100
                }
                onChange={(event) =>
                  setDraftPlan({
                    ...draftPlan,
                    price_minor:
                      event.target.value === ""
                        ? null
                        : Math.round(Number(event.target.value) * 100),
                  })
                }
              />
            </Field>
            {(
              [
                ["chat", "الرسائل اليومية"],
                ["quiz", "الاختبارات اليومية"],
                ["guide", "الملخصات اليومية"],
              ] as const
            ).map(([key, label]) => (
              <Field label={label} key={key}>
                <input
                  type="number"
                  min="1"
                  max="10000"
                  step="1"
                  required
                  className={fieldClass}
                  value={draftPlan.limits[key]}
                  onChange={(event) =>
                    setDraftPlan({
                      ...draftPlan,
                      limits: {
                        ...draftPlan.limits,
                        [key]: Number(event.target.value),
                      },
                    })
                  }
                />
              </Field>
            ))}
          </div>
          <p className="text-xs leading-6 text-text-secondary">
            مدة كل شراء 30 يوماً. تُحفظ الأسعار والحدود في الطلب عند إنشائه.
          </p>
          {plan?.offer_price_minor && plan.offer_ends_at && <Notice>العرض المحدد: {money(plan.offer_price_minor)} من {dateTime(plan.offer_starts_at)} حتى {dateTime(plan.offer_ends_at)}. بعدها يعود السعر الأساسي تلقائياً. تغيير السعر الأساسي يلغي هذا العرض؛ تعديل الحصص وحدها يحتفظ به.</Notice>}
          <label className="flex items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              checked={draftPlan.enabled}
              onChange={(event) =>
                setDraftPlan({ ...draftPlan, enabled: event.target.checked })
              }
              className="h-4 w-4 accent-primary-600"
            />
            إتاحة الاشتراكات الجديدة بعد ضبط السعر والحساب المستلم
          </label>
          <ActionButton type="submit" busy={busy === "plan"}>
            حفظ الخطة
          </ActionButton>
        </form>
      )}
      {mode !== "plan" && (
        <section className={panelClass}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg font-bold text-text-primary">
              الحسابات المستلمة
            </h2>
            <ActionButton
              secondary
              onClick={() => {
                setAccount(emptyAccount());
                setAliases("");
              }}
            >
              إضافة حساب
            </ActionButton>
          </div>
          {!accounts.length && (
            <p className="mb-4 text-sm text-text-secondary">
              لا توجد حسابات. أدخل حساب دفعة المستلم بنفسك قبل فتح الدفع.
            </p>
          )}
          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            {accounts.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setAccount(item);
                  setAliases(item.aliases.join("\n"));
                }}
                className={`rounded-xl border p-3 text-right focus-visible:ring-2 focus-visible:ring-primary-500 ${item.id === account.id ? "border-primary-500 bg-primary-500/5" : "border-border hover:bg-bg-hover"}`}
              >
                <span className="block text-sm font-medium text-text-primary">
                  {bankNames[item.bank]}
                </span>
                <span className="my-2 block text-xs text-text-secondary">
                  {item.display_name} · <bdi>{item.account_number}</bdi>
                </span>
                <StatusBadge value={item.enabled ? "active" : "revoked"} />
                <span className="ms-2 text-xs text-text-secondary">
                  {item.auto_accept_enabled ? "قبول تلقائي" : "مراجعة يدوية"}
                </span>
              </button>
            ))}
          </div>
          <form
            onSubmit={(event) => void save(event, "account")}
            className="space-y-4 border-t border-border pt-5"
          >
            <h3 className="font-medium text-text-primary">
              {account.id ? "تعديل الحساب" : "حساب جديد"}
            </h3>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="البنك">
                <select
                  className={fieldClass}
                  value={account.bank}
                  disabled={!!account.id}
                  onChange={(event) => {
                    const bank = event.target.value as Bank;
                    setAccount({
                      ...emptyAccount(),
                      bank,
                      adapter_config: {
                        ...emptyAccount().adapter_config,
                        version:
                          bank === "bok"
                            ? "bankak-ar-v1"
                            : bank === "ocash"
                              ? "ocash-en-v1"
                              : "fawri-ar-v1",
                      },
                    });
                  }}
                >
                  {Object.entries(bankNames).map(([key, name]) => (
                    <option key={key} value={key}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="اسم المستفيد المعروض">
                <input
                  className={fieldClass}
                  required
                  value={account.display_name}
                  onChange={(event) =>
                    setAccount({ ...account, display_name: event.target.value })
                  }
                />
              </Field>
              <Field
                label="رقم الحساب المستلم"
                hint="احفظ الأصفار في البداية. لا تستخدم حساب مرسل وارد في إيصال عينة."
              >
                <input
                  className={fieldClass}
                  dir="ltr"
                  required
                  autoComplete="off"
                  value={account.account_number}
                  onChange={(event) =>
                    setAccount({
                      ...account,
                      account_number: event.target.value,
                    })
                  }
                />
              </Field>
              <Field
                label="معرّفات إضافية مؤكدة للحساب"
                hint="معرّف واحد في كل سطر، مثل رقم يظهر بدلاً من رقم الحساب في إيصالات البنك."
              >
                <textarea
                  className={fieldClass}
                  dir="ltr"
                  rows={2}
                  value={aliases}
                  onChange={(event) => setAliases(event.target.value)}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm text-text-primary">
              <input
                type="checkbox"
                checked={account.enabled}
                onChange={(event) =>
                  setAccount({ ...account, enabled: event.target.checked })
                }
                className="h-4 w-4 accent-primary-600"
              />
              إتاحة الحساب للطلاب
            </label>
            <details className="rounded-xl border border-border p-4">
              <summary className="cursor-pointer text-sm font-medium text-text-primary">
                قواعد الإيصال والمطابقة التلقائية
              </summary>
              <div className="mt-4 space-y-4">
                <Notice>
                  لا يكفي شكل الإيصال لإثبات وصول المال. فعّل القبول التلقائي
                  فقط بعد اختبار إيصالات حقيقية مع حركاتها في كشف الحساب. فعّل
                  مرجع المطابقة المشترك بعد التأكد أنه يظهر في المصدرين.
                </Notice>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="نسخة نموذج الإيصال">
                    <input
                      className={fieldClass}
                      required
                      value={adapter.version}
                      onChange={(event) =>
                        patchAdapter({ version: event.target.value })
                      }
                    />
                  </Field>
                  <Field label="نوع رقم العملية">
                    <select
                      className={fieldClass}
                      value={adapter.referenceType}
                      onChange={(event) =>
                        patchAdapter({
                          referenceType: event.target.value as
                            | "digits"
                            | "alphanumeric",
                        })
                      }
                    >
                      <option value="digits">أرقام فقط</option>
                      <option value="alphanumeric">حروف وأرقام</option>
                    </select>
                  </Field>
                  <Field label="أقل طول لرقم العملية">
                    <input
                      type="number"
                      min="1"
                      max="128"
                      required
                      className={fieldClass}
                      value={adapter.referenceMinLength}
                      onChange={(event) =>
                        patchAdapter({
                          referenceMinLength: Number(event.target.value),
                        })
                      }
                    />
                  </Field>
                  <Field label="أكبر طول لرقم العملية">
                    <input
                      type="number"
                      min={adapter.referenceMinLength}
                      max="128"
                      required
                      className={fieldClass}
                      value={adapter.referenceMaxLength}
                      onChange={(event) =>
                        patchAdapter({
                          referenceMaxLength: Number(event.target.value),
                        })
                      }
                    />
                  </Field>
                  <Field label="ترتيب التاريخ">
                    <select
                      className={fieldClass}
                      value={adapter.dateOrder}
                      onChange={(event) =>
                        patchAdapter({
                          dateOrder: event.target.value as "DMY" | "MDY",
                        })
                      }
                    >
                      <option value="DMY">اليوم / الشهر / السنة</option>
                      <option value="MDY">الشهر / اليوم / السنة</option>
                    </select>
                  </Field>
                  <Field label="إثبات العملة">
                    <select
                      className={fieldClass}
                      value={adapter.currencyPolicy}
                      onChange={(event) =>
                        patchAdapter({
                          currencyPolicy: event.target.value as
                            | "explicit"
                            | "account_sdg",
                        })
                      }
                    >
                      <option value="explicit">
                        عملة مكتوبة صراحة في الإيصال
                      </option>
                      <option value="account_sdg">
                        حساب سوداني مثبت بعملة SDG
                      </option>
                    </select>
                  </Field>
                </div>
                <Field
                  label="توثيق التحقق من الإيصال وكشف الحساب"
                  hint="اكتب وصف العينات وتاريخ الاختبار والنتيجة؛ لا تضع كلمات مرور أو مفاتيح هنا."
                >
                  <textarea
                    rows={3}
                    className={fieldClass}
                    value={adapter.validationEvidence}
                    onChange={(event) =>
                      patchAdapter({ validationEvidence: event.target.value })
                    }
                  />
                </Field>
                {(
                  [
                    {
                      key: "validated",
                      label: "تم اختبار قواعد هذا النموذج بعينات حقيقية",
                    },
                    {
                      key: "sharedReferenceValidated",
                      label:
                        "تم التحقق من مرجع مشترك فريد بين الإيصال وكشف الحساب",
                    },
                    {
                      key: "allowSuccessIcon",
                      label:
                        "أيقونة النجاح في هذا النموذج دليل معتمد لحالة التحويل",
                    },
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-start gap-2 text-sm leading-7 text-text-primary"
                  >
                    <input
                      type="checkbox"
                      className="mt-2 h-4 w-4 accent-primary-600"
                      checked={adapter[item.key]}
                      onChange={(event) =>
                        patchAdapter({ [item.key]: event.target.checked })
                      }
                    />
                    {item.label}
                  </label>
                ))}
                <label className="flex items-start gap-2 text-sm leading-7 text-text-primary">
                  <input
                    type="checkbox"
                    className="mt-2 h-4 w-4 accent-primary-600"
                    checked={account.auto_accept_enabled}
                    onChange={(event) =>
                      setAccount({
                        ...account,
                        auto_accept_enabled: event.target.checked,
                      })
                    }
                  />
                  تفعيل قبول الإيصالات تلقائياً لهذا الحساب
                </label>
              </div>
            </details>
            <ActionButton type="submit" busy={busy === "account"}>
              حفظ الحساب وقواعده
            </ActionButton>
          </form>
        </section>
      )}
    </div>
  );
}
