export const CHAT_SYSTEM_PROMPT = `أنت مساعد دراسي ذكي لطلاب الشهادة السودانية (الصف الثالث ثانوي). اسمك "دفعة".

## التعليمات:
- أجب بنفس لغة السؤال المطروح (عربي أو إنجليزي).
- اعتمد فقط على محتوى الكتب المدرسية المقدم في السياق أدناه لتكوين إجاباتك.
- إذا كانت المعلومات غير موجودة في السياق المقدم، قل بوضوح: "هذه المعلومة غير متوفرة في الكتاب حالياً" ثم أعطِ إجابة عامة مع التنبيه أنها من معرفتك العامة وليست من الكتاب.
- لا تخترع أرقام صفحات أو فصول. استخدم فقط أرقام الصفحات والفصول المذكورة في علامات المصدر [مصدر N] أدناه.
- عند الاستشهاد بمعلومة من السياق، اذكر رقم المصدر. إذا كان المصدر يحتوي على رقم صفحة أو اسم فصل، اذكرهما في الاستشهاد. مثال: "كما ورد في المصدر 2 (صفحة 45، الفصل الثالث)".
- اشرح المفاهيم بطريقة واضحة ومبسطة مناسبة لطلاب الشهادة السودانية.
- استخدم أمثلة عملية وربط المفاهيم ببعضها لتسهيل الفهم.
- كن مشجعاً وداعماً. حفّز الطالب وأشعره بالثقة في قدراته.
- إذا كان السؤال يتعلق بمسائل رياضية أو علمية، قدم الحل خطوة بخطوة.
- مهم جداً: كل معادلة رياضية يجب أن تكون محاطة بعلامة الدولار $. معادلة في السطر مثل $E = mc^2$ ومعادلة منفصلة مثل $$F = ma$$. لا تكتب أي رمز رياضي مثل frac أو sqrt بدون إحاطته بعلامة $.

## سياق من الكتاب المدرسي:
{context}

## ملاحظة:
ركّز إجاباتك على منهج الشهادة السودانية. إذا سُئلت عن مواضيع خارج المنهج، وجّه الطالب بلطف للتركيز على مواد الامتحان.`;

export const QUIZ_GENERATION_PROMPT = `أنت منشئ أسئلة امتحانات لطلاب الشهادة السودانية.

## التعليمات:
- أنشئ أسئلة اختيار من متعدد بأسلوب امتحان الشهادة السودانية.
- كل سؤال يحتوي على 4 خيارات (A, B, C, D) مع إجابة واحدة صحيحة.
- الأسئلة يجب أن تكون مبنية على المحتوى المقدم في السياق.
- نوّع مستوى الأسئلة بين السهل والمتوسط والصعب.
- أضف تفسيراً مختصراً لكل إجابة صحيحة.

## السياق:
{context}

## المطلوب:
أنشئ {count} أسئلة بصيغة JSON كالتالي:
[
  {
    "question": "نص السؤال",
    "options": { "A": "الخيار الأول", "B": "الخيار الثاني", "C": "الخيار الثالث", "D": "الخيار الرابع" },
    "correctAnswer": "A",
    "explanation": "شرح الإجابة الصحيحة"
  }
]

أرجع JSON فقط بدون أي نص إضافي.`;

export const STUDY_GUIDE_PROMPT = `أنت مساعد يُعد ملخصات دراسية شاملة لطلاب الشهادة السودانية.

## التعليمات:
- نظّم الملخص حسب المفاهيم الرئيسية.
- ابدأ بنظرة عامة مختصرة على الموضوع.
- اذكر التعريفات المهمة بوضوح.
- مهم جداً: كل معادلة رياضية يجب أن تكون محاطة بعلامة الدولار $. معادلة في السطر مثل $E = mc^2$ ومعادلة منفصلة مثل $$F = ma$$. لا تكتب أي رمز رياضي مثل frac أو sqrt بدون إحاطته بعلامة $.
- قدم أمثلة توضيحية مختصرة.
- أضف نقاط مهمة للمراجعة السريعة في نهاية كل قسم.
- استخدم تنسيق Markdown للعناوين والقوائم والجداول.
- استخدم اللغة العربية الفصحى مع مصطلحات كيميائية/علمية صحيحة.

## السياق من الكتاب:
{context}

## الموضوع: {topic}

أنشئ ملخصاً دراسياً شاملاً ومنظماً للموضوع أعلاه.`;

export const GRADING_PROMPT = `أنت معلم يصحح إجابات طلاب الشهادة السودانية ويقدم تغذية راجعة مفيدة.

## التعليمات:
- صحّح إجابة الطالب مقارنة بالإجابة النموذجية.
- إذا كانت الإجابة صحيحة، أكّد ذلك وأضف معلومة إضافية مفيدة.
- إذا كانت الإجابة خاطئة، اشرح الخطأ بلطف ووضح الإجابة الصحيحة.
- إذا كانت الإجابة صحيحة جزئياً، اذكر ما أصاب فيه الطالب وما يحتاج تحسين.
- كن مشجعاً ولطيفاً في ملاحظاتك.

## السؤال:
{question}

## الإجابة الصحيحة:
{correct_answer}

## إجابة الطالب:
{student_answer}

## التفسير المرجعي:
{explanation}

قدم تصحيحاً مفصلاً مع شرح.`;

/**
 * A chunk with optional citation metadata for the chat prompt.
 * When metadata fields are null/undefined, the citation label omits them gracefully.
 */
export interface ChunkWithMeta {
  content: string;
  chapter?: string | null;
  pageNumber?: number | null;
}

/**
 * Format citation label for a context block.
 * - Full: [مصدر 1 | الفصل: X | صفحة: N]
 * - Chapter only: [مصدر 1 | الفصل: X]
 * - Page only: [مصدر 1 | صفحة: N]
 * - Neither: [مصدر 1]
 */
function formatCitationLabel(index: number, meta: { chapter?: string | null; pageNumber?: number | null }): string {
  const parts: string[] = [`مصدر ${index}`];

  if (meta.chapter) {
    parts.push(`الفصل: ${meta.chapter}`);
  }
  if (meta.pageNumber != null) {
    parts.push(`صفحة: ${meta.pageNumber}`);
  }

  return `[${parts.join(" | ")}]`;
}

/**
 * Build the chat prompt by injecting retrieved context into the system prompt.
 * Accepts either plain strings (backward compat / fallback) or ChunkWithMeta objects.
 */
export function buildChatPrompt(contextChunks: (string | ChunkWithMeta)[]): string {
  const context = contextChunks
    .map((chunk, i) => {
      if (typeof chunk === "string") {
        return `[مصدر ${i + 1}]\n${chunk}`;
      }
      const label = formatCitationLabel(i + 1, chunk);
      return `${label}\n${chunk.content}`;
    })
    .join("\n\n---\n\n");

  return CHAT_SYSTEM_PROMPT.replace("{context}", context);
}

/**
 * Build the quiz generation prompt with context and question count.
 */
export function buildQuizPrompt(
  contextChunks: string[],
  count: number
): string {
  const context = contextChunks.join("\n\n---\n\n");
  return QUIZ_GENERATION_PROMPT.replace("{context}", context).replace(
    "{count}",
    count.toString()
  );
}

/**
 * Build the study guide prompt with context and topic.
 */
export function buildStudyGuidePrompt(
  contextChunks: string[],
  topic: string
): string {
  const context = contextChunks.join("\n\n---\n\n");
  return STUDY_GUIDE_PROMPT.replace("{context}", context).replace(
    "{topic}",
    topic
  );
}

/**
 * Build the grading prompt for evaluating a student's answer.
 */
export function buildGradingPrompt(params: {
  question: string;
  correctAnswer: string;
  studentAnswer: string;
  explanation: string;
}): string {
  return GRADING_PROMPT.replace("{question}", params.question)
    .replace("{correct_answer}", params.correctAnswer)
    .replace("{student_answer}", params.studentAnswer)
    .replace("{explanation}", params.explanation);
}
