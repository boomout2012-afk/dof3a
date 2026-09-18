const labels: Record<string, string> = {
  automatic_checks_disabled: "يحتاج هذا الحساب إلى مراجعة الدفع يدوياً.",
  unsupported_receipt_template: "صيغة الإيصال غير مدعومة للفحص التلقائي.",
  success_not_established: "لا يظهر تأكيد نجاح التحويل بوضوح.",
  transfer_not_successful: "لم يُثبت نجاح التحويل.",
  invalid_or_missing_reference: "رقم العملية غير واضح أو لا يطابق صيغة البنك.",
  invalid_reference: "رقم العملية غير صحيح.",
  recipient_mismatch_or_unclear: "الحساب المستلم غير واضح أو لا يطابق حساب الدفع.",
  destination_mismatch: "الحساب المستلم لا يطابق حساب الدفع.",
  amount_mismatch_or_unclear: "المبلغ غير واضح أو لا يطابق سعر الاشتراك.",
  amount_mismatch: "مبلغ التحويل لا يطابق سعر الاشتراك.",
  currency_mismatch_or_unclear: "عملة التحويل غير واضحة أو غير مطابقة.",
  currency_mismatch: "عملة التحويل غير مطابقة.",
  transaction_date_outside_window: "وقت التحويل غير واضح، أو يسبق رفع الإيصال بأكثر من 72 ساعة، أو يظهر في المستقبل.",
  outside_order_window: "وقت التحويل خارج الفترة المسموحة لهذا الطلب.",
  invalid_date: "وقت التحويل غير واضح أو يظهر بتاريخ مستقبلي.",
  checkout_expired: "انتهت مهلة رفع الإيصال لهذا الطلب.",
  receipt_needs_review: "توجد تفاصيل في الإيصال تحتاج إلى مراجعة.",
  manual_review_required: "يحتاج الإيصال إلى مراجعة من فريق المدفوعات.",
  invalid_fields: "بعض بيانات التحويل غير واضحة أو غير صحيحة.",
  bank_mismatch: "بنك الإيصال لا يطابق البنك المختار.",
  missing_evidence: "إثبات التحويل غير مكتمل.",
  duplicate_receipt: "استُخدم هذا الإيصال في طلب آخر.",
  duplicate_transaction: "رقم العملية مرتبط بطلب آخر.",
  duplicate_transaction_or_receipt: "الإيصال أو رقم العملية مرتبط بطلب آخر.",
  processing_attempts_exhausted: "تعذّر إكمال الفحص المتكرر؛ سيتابع فريق المدفوعات الطلب.",
  extraction_failed: "تعذّرت قراءة الإيصال. أعد المحاولة أو انتظر المراجعة.",
  paid_extraction_not_configured: "الفحص التلقائي غير متاح حالياً؛ يحتاج الإيصال إلى مراجعة.",
  reversal: "يشير كشف البنك إلى عكس التحويل.",
  conflicting_statement_rows: "توجد بيانات مختلفة للعملية نفسها في كشوف البنك.",
  manual_unmatch: "أُلغيت مطابقة هذا الطلب مع كشف البنك للمراجعة.",
  statement_transaction_flagged: "توجد ملاحظة على العملية المقابلة في كشف البنك.",
  statement_amount_mismatch: "مبلغ كشف البنك لا يطابق مبلغ الإيصال.",
  statement_date_mismatch: "تاريخ كشف البنك لا يطابق تاريخ الإيصال.",
  transaction_already_matched: "عملية كشف البنك مرتبطة بطلب آخر.",
  missing_bank_credit: "لم يظهر إيداع مطابق في كشف البنك المغطي للفترة.",
  reference_mapping_unverified: "تعذّر ربط رقم الإيصال برقم العملية في كشف البنك تلقائياً.",
  reference_chronology_unavailable: "لا تتوفر عمليات مؤكدة كافية لمقارنة رقم العملية ووقتها؛ يحتاج الإيصال إلى مراجعة.",
  reference_chronology_unsupported: "صيغة رقم العملية لا تسمح بمقارنة ترتيب التحويلات تلقائياً.",
  reference_chronology_conflict: "وقت التحويل لا يتوافق مع ترتيب رقم العملية في سجلات البنك.",
  reference_statement_mismatch: "بيانات الإيصال لا تتوافق مع حالة العملية أو مبلغها في كشف البنك.",
  reference_chronology_ambiguous: "يوجد رقم عملية مشابه في سجلات البنك؛ يلزم التحقق منه يدوياً.",
};

/** Unknown diagnostic codes stay private instead of becoming customer-facing copy. */
export function paymentReasonLabel(reason: string): string {
  return Object.prototype.hasOwnProperty.call(labels, reason)
    ? labels[reason]
    : "توجد ملاحظة إضافية تحتاج إلى مراجعة فريق المدفوعات.";
}

export function paymentReasonLabels(reasons: string[]): string[] {
  return [...new Set(reasons.map(paymentReasonLabel))];
}
