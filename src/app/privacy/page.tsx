import Link from "next/link";

export const metadata = {
  title: "سياسة الخصوصية | دفعة",
  description: "سياسة الخصوصية لمنصة دفعة التعليمية",
};

export default function PrivacyPage() {
  return (
    <div className="min-h-screen bg-bg px-4 py-12" dir="rtl" lang="ar">
      <div className="max-w-2xl mx-auto">
        <Link
          href="/"
          className="text-text-secondary hover:text-primary-400 transition-colors mb-8 inline-block"
        >
          ← الرئيسية
        </Link>

        <h1 className="text-3xl font-display font-bold text-text-primary mb-8">
          سياسة الخصوصية
        </h1>

        <div className="space-y-6 text-text-secondary leading-relaxed">
          <section>
            <h2 className="text-xl font-display font-semibold text-text-primary mb-3">
              ما البيانات التي نجمعها
            </h2>
            <p>
              عند التسجيل في دفعة، نجمع اسمك الكامل، بريدك الإلكتروني، ومسارك
              الأكاديمي (علمي أو أدبي). نحتفظ أيضاً بسجل محادثاتك مع المساعد
              الذكي، الاختبارات التي أنشأتها، والملخصات الدراسية لتتمكن من
              الرجوع إليها لاحقاً.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-semibold text-text-primary mb-3">
              كيف نستخدم بياناتك
            </h2>
            <p>
              نستخدم بياناتك فقط لتقديم خدمة المساعدة الدراسية. أسئلتك تُرسل
              إلى خدمة الذكاء الاصطناعي (Google Gemini) لتوليد الإجابات. لا نبيع
              بياناتك ولا نشاركها مع أطراف ثالثة لأغراض تسويقية.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-semibold text-text-primary mb-3">
              حماية البيانات
            </h2>
            <p>
              بياناتك مخزنة في Supabase مع تشفير أثناء النقل وأثناء التخزين. كل
              مستخدم يمكنه الوصول فقط لبياناته الخاصة عبر سياسات أمان على مستوى
              قاعدة البيانات (RLS).
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-semibold text-text-primary mb-3">
              إيصالات الدفع والاشتراكات
            </h2>
            <p>
              عند شراء اشتراك، نحفظ طلب الدفع وصورة الإيصال والبيانات المستخرجة منه،
              مثل رقم العملية والمبلغ والحساب المستلم وتاريخ التحويل. تُحفظ الأدلة
              في مساحة خاصة؛ يمكنك الاطلاع على إيصالاتك، ويستطيع مسؤولو المدفوعات
              مراجعتها ومطابقتها مع كشوف البنك. تُرسل صورة الإيصال إلى خدمة Google
              Gemini المدفوعة لاستخراج بيانات الدفع، بعد موافقتك في صفحة الرفع.
              القبول المبدئي للإيصال يفعّل الاشتراك، ثم نتحقق من وصول التحويل
              بمراجعة كشف الحساب. لا تُشارك هذه الأدلة لأغراض تسويقية.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-semibold text-text-primary mb-3">
              حدود الاستخدام
            </h2>
            <p>
              لحماية جودة الخدمة، هناك حدود يومية لعدد المحادثات والاختبارات
              والملخصات. هذه الحدود قابلة للتعديل وتتجدد يومياً عند منتصف الليل
              بتوقيت السودان.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-semibold text-text-primary mb-3">
              حقوقك
            </h2>
            <p>
              يمكنك طلب حذف حسابك وجميع بياناتك في أي وقت عبر التواصل معنا.
              عند حذف الحساب، تُحذف جميع البيانات المرتبطة بشكل نهائي.
            </p>
          </section>

          <section>
            <h2 className="text-xl font-display font-semibold text-text-primary mb-3">
              التواصل
            </h2>
            <p>
              لأي استفسار حول الخصوصية، تواصل معنا عبر صفحة التواصل في الموقع.
            </p>
          </section>

          <p className="text-sm text-text-secondary/60 pt-4 border-t border-border">
            آخر تحديث: سبتمبر 2026
          </p>
        </div>
      </div>
    </div>
  );
}
