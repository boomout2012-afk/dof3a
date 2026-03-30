import type { QuestionType } from "@/lib/quiz-types";

// ---------------------------------------------------------------------------
// Subject Curriculum Metadata
// ---------------------------------------------------------------------------

/**
 * Structured curriculum knowledge for each الشهادة السودانية subject.
 * Consumed by prompt builders to inject subject-specific guidance, and
 * by S05 (quiz generation) to select question formats.
 */
export interface SubjectCurriculumMeta {
  /** Description of how this subject's الشهادة السودانية exam is structured */
  examFormat: string;
  /** Textbook organisational convention (باب / وحدة / فصل / chapter) */
  textbookStructure: string;
  /** High-frequency exam topics */
  keyTopics: string[];
  /** Teaching approach — calculation-focused, essay-focused, etc. */
  pedagogicalNotes: string;
  /** Whether LaTeX math formatting instructions should be reinforced */
  latexHeavy: boolean;
}

/**
 * Keyed by subject `id` from constants.ts (physics, chemistry, …).
 * This is the single source of Sudanese-curriculum metadata that prompt
 * builders and quiz-format selectors read from.
 */
export const SUBJECT_CURRICULUM_MAP: Record<string, SubjectCurriculumMeta> = {
  physics: {
    examFormat:
      "مسائل حسابية واشتقاق معادلات مع أسئلة نظرية قصيرة. الامتحان يركز على حل المسائل العددية وتطبيق القوانين الفيزيائية.",
    textbookStructure: "4 أبواب و15 فصلاً. التنظيم: باب ← فصل.",
    keyTopics: [
      "المجال التثاقلي والحركة الدائرية",
      "الموجات والضوء",
      "المجالات المغنطيسية والكهربية",
      "الذرة والاتصالات",
      "قوانين نيوتن",
      "الشغل والطاقة",
    ],
    pedagogicalNotes:
      "مادة حسابية بالدرجة الأولى. الطالب يحتاج تدريباً مكثفاً على حل المسائل خطوة بخطوة مع كتابة القانون والتعويض والوحدات.",
    latexHeavy: true,
  },

  chemistry: {
    examFormat:
      "مزيج من الأسئلة النظرية والحسابية. أسئلة المعادلات الكيميائية والموازنة والتفاعلات العضوية شائعة جداً.",
    textbookStructure: "3 وحدات رئيسية. التنظيم: وحدة ← موضوع.",
    keyTopics: [
      "الكيمياء العضوية والمشتقات الهيدروكربونية",
      "الأحماض والقواعد والأملاح",
      "التحليل الكيميائي الكيفي",
      "موازنة المعادلات الكيميائية",
      "التفاعلات العضوية (الإضافة، الاستبدال، الأكسدة)",
    ],
    pedagogicalNotes:
      "تحتاج ربط بين التركيب البنائي والخواص الكيميائية. الرسم البنائي للمركبات العضوية مهم جداً في الامتحان.",
    latexHeavy: true,
  },

  math: {
    examFormat:
      "مسائل حسابية وبراهين رياضية فقط. لا توجد أسئلة نظرية — كل الأسئلة تتطلب حلاً كاملاً مع الخطوات.",
    textbookStructure:
      "3 كتب منفصلة (الرياضيات الأساسية، الرياضيات المتخصصة 1 و2). التنظيم: وحدة ← درس.",
    keyTopics: [
      "التفاضل والتكامل",
      "الجبر والمعادلات",
      "الهندسة التحليلية",
      "المتتاليات والمتسلسلات",
      "الاحتمالات والإحصاء",
      "المصفوفات والمحددات",
    ],
    pedagogicalNotes:
      "مادة حل مسائل بحتة. يجب التدريب على نماذج الامتحانات السابقة. كل خطوة في الحل تُحسب في الدرجات.",
    latexHeavy: true,
  },

  biology: {
    examFormat:
      "أسئلة نظرية مع رسم بياني وتعليقات. أسئلة المقارنة والتعريفات شائعة. بعض الأسئلة تتطلب رسم أشكال توضيحية.",
    textbookStructure: "وحدات مقسمة حسب أجهزة الجسم والأنظمة الحيوية. التنظيم: وحدة ← فصل.",
    keyTopics: [
      "الوراثة وقوانين مندل",
      "التكاثر في الكائنات الحية",
      "الجهاز العصبي والهرموني",
      "التنفس الخلوي والبناء الضوئي",
      "التصنيف والتنوع الحيوي",
      "البيئة والنظام البيئي",
    ],
    pedagogicalNotes:
      "تحتاج حفظ دقيق للمصطلحات العلمية. الرسم التوضيحي مع التأشير يأتي كثيراً. أسئلة المقارنة (قارن بين X وY) متكررة.",
    latexHeavy: false,
  },

  arabic: {
    examFormat:
      "أسئلة نحو وصرف (إعراب كلمات وجمل)، أسئلة بلاغة، نصوص أدبية مع أسئلة فهم واستيعاب، وتعبير (مقال أو موضوع إنشائي).",
    textbookStructure: "أقسام منفصلة: قواعد النحو، البلاغة، الأدب والنصوص، التعبير. التنظيم: قسم ← موضوع.",
    keyTopics: [
      "أسلوب الشرط (الجازم وغير الجازم)",
      "النسب وقواعده",
      "الجامد والمشتق (اسم الفاعل، اسم المفعول، الصفة المشبهة)",
      "جمع التكسير",
      "الإضافة وأحكامها",
      "الإعراب التفصيلي",
      "أفعال المدح والذم",
    ],
    pedagogicalNotes:
      "مادة تعتمد على الحفظ والتطبيق. الإعراب يأتي في كل امتحان بدون استثناء. يجب التدريب على إعراب الجمل الكاملة.",
    latexHeavy: false,
  },

  english: {
    examFormat:
      "Grammar exercises (fill-in, correction), reading comprehension passages, guided/free essay writing, and vocabulary questions.",
    textbookStructure: "Units organized by theme. Each unit: reading → grammar → writing. التنظيم: Unit ← Lesson.",
    keyTopics: [
      "Tenses (present, past, future — simple/continuous/perfect)",
      "Passive voice",
      "Conditional sentences",
      "Reported speech",
      "Essay writing (argumentative, descriptive)",
      "Reading comprehension strategies",
    ],
    pedagogicalNotes:
      "يحتاج الطالب ممارسة الكتابة الفعلية. القواعد تُختبر بالتطبيق لا الحفظ. أسئلة الاستيعاب تتطلب فهم السياق.",
    latexHeavy: false,
  },

  islamic: {
    examFormat:
      "حفظ آيات قرآنية وأحاديث مع الشرح والتفسير. أسئلة الفقه والعقيدة نظرية. بعض الأسئلة تتطلب استدلالاً بالنص.",
    textbookStructure: "أقسام: القرآن الكريم والتفسير، الحديث، الفقه، العقيدة والتوحيد. التنظيم: قسم ← درس.",
    keyTopics: [
      "تفسير السور والآيات المقررة",
      "شرح الأحاديث النبوية",
      "أحكام العبادات (الصلاة، الزكاة، الصيام، الحج)",
      "أحكام المعاملات",
      "السيرة النبوية",
      "العقيدة والتوحيد",
    ],
    pedagogicalNotes:
      "تحتاج حفظاً دقيقاً للنصوص القرآنية والأحاديث. الاستدلال بالدليل من القرآن والسنة يُكسب الطالب درجات إضافية.",
    latexHeavy: false,
  },

  geography: {
    examFormat:
      "أسئلة نظرية مع خرائط ورسم بياني. أسئلة عللي/فسّري شائعة. بعض الأسئلة تتطلب رسم خرائط أو تحديد مواقع.",
    textbookStructure: "وحدات حسب الموضوع (جغرافيا طبيعية، بشرية، اقتصادية). التنظيم: وحدة ← فصل.",
    keyTopics: [
      "المناخ والطقس في السودان وأفريقيا",
      "الموارد الطبيعية والزراعة",
      "السكان والتوزيع الجغرافي",
      "التضاريس والأقاليم الجغرافية",
      "الجغرافيا الاقتصادية",
    ],
    pedagogicalNotes:
      "تحتاج ربط المعلومات بالخرائط. أسئلة التعليل (عللي) تتطلب إجابات مركبة. حفظ الإحصائيات والأرقام مهم.",
    latexHeavy: false,
  },

  history: {
    examFormat:
      "أسئلة مقالية وأسئلة قصيرة. التواريخ والأحداث والشخصيات التاريخية. أسئلة التحليل والمقارنة شائعة.",
    textbookStructure: "فترات تاريخية مرتبة زمنياً. التنظيم: فترة ← موضوع.",
    keyTopics: [
      "تاريخ السودان الحديث والمعاصر",
      "الحركة الوطنية السودانية",
      "الاستعمار والمقاومة",
      "التاريخ العربي الإسلامي",
      "الحرب العالمية الأولى والثانية",
      "حركات التحرر في أفريقيا",
    ],
    pedagogicalNotes:
      "مادة مقالية. الطالب يحتاج ترتيب الأفكار والربط بين الأحداث والأسباب والنتائج. التواريخ الدقيقة مهمة.",
    latexHeavy: false,
  },

  // Sciences — electives

  computer_science: {
    examFormat:
      "5 أبواب بوزن متساوٍ (20 درجة لكل باب): دوائر منطقية وعد ثنائي، بنائيات بيانات، خوارزميات، نظم تشغيل، تحليل وتصميم نظم. أسئلة موضوعية + مسائل تطبيقية.",
    textbookStructure: "5 أبواب. التنظيم: باب ← موضوع.",
    keyTopics: [
      "الدوائر المنطقية والعد الثنائي",
      "بنائيات البيانات (المصفوفات، القوائم المتصلة، الأشجار)",
      "خوارزميات البحث والترتيب",
      "نظم التشغيل (يونكس)",
      "تحليل وتصميم النظم الآلية",
    ],
    pedagogicalNotes:
      "مادة تجمع بين النظري والتطبيقي. يحتاج الطالب فهم المفاهيم الأساسية ثم تطبيقها في حل المسائل. التحويل بين الأنظمة العددية والعمليات الثنائية تأتي كثيراً.",
    latexHeavy: false,
  },

  engineering: {
    examFormat:
      "4 أسئلة إجبارية: ميكانيكا (28 درجة)، كهرباء (25 درجة)، رسم هندسي (25 درجة)، هندسة مدنية (22 درجة). كل سؤال قسمين: نظري + تطبيقي (مسائل).",
    textbookStructure: "4 أبواب: الرسم الهندسي، الميكانيكا، الكهرباء، الهندسة المدنية. التنظيم: باب ← موضوع.",
    keyTopics: [
      "الميكانيكا والقوى",
      "الدوائر الكهربائية",
      "الرسم الهندسي والإسقاط",
      "هندسة الموائع",
      "الخواص الميكانيكية للمواد",
    ],
    pedagogicalNotes:
      "مادة تطبيقية حسابية بدرجة كبيرة. يجب التدريب على حل المسائل مع رسم المخططات والدوائر. 60% من الدرجات للأسئلة التطبيقية.",
    latexHeavy: true,
  },

  family_science: {
    examFormat:
      "6 أسئلة إجبارية تغطي 6 أبواب: التغذية العامة (20)، الأمراض المرتبطة بسوء التغذية (20)، الصحة العامة والخدمات الصحية (20)، الأمن الغذائي وتغذية الطوارئ (15)، صحة وسلامة الغذاء (15)، صحة المجتمع (10). أسئلة صواب وخطأ + مقارنة + تعليل + مقالة قصيرة.",
    textbookStructure: "6 أبواب. التنظيم: باب ← درس.",
    keyTopics: [
      "التغذية العامة والعناصر الغذائية",
      "الأمراض المرتبطة بسوء التغذية",
      "الصحة العامة والتطعيمات",
      "الأمن الغذائي",
      "صحة وسلامة الغذاء وضبط الجودة",
      "صحة المجتمع",
    ],
    pedagogicalNotes:
      "مادة نظرية تعتمد على الحفظ والفهم. أسئلة المقارنة والتعليل شائعة. يحتاج الطالب حفظ التعريفات والتصنيفات وفهم العلاقات بين المفاهيم.",
    latexHeavy: false,
  },

  // Arts — mandatory

  math_basic: {
    examFormat:
      "5 أسئلة إجبارية: السؤال الأول (20 درجة - إكمال + اختيار من متعدد + صواب وخطأ يغطي كل الوحدات)، أسئلة الدوال والنهايات (15)، التفاضل والتكامل (25)، الإحصاء (20)، الاحتمالات والمصفوفات (20). مسائل حسابية فقط.",
    textbookStructure: "6 وحدات: الدوال الحقيقية والنهايات، التفاضل، التكامل، الإحصاء، الاحتمالات، المصفوفات. التنظيم: وحدة ← بند.",
    keyTopics: [
      "الدوال الحقيقية والنهايات",
      "التفاضل وتطبيقاته",
      "التكامل",
      "الإحصاء (الوسط الحسابي والانحراف المعياري)",
      "الاحتمالات",
      "المصفوفات والعمليات عليها",
    ],
    pedagogicalNotes:
      "مادة حل مسائل مثل الرياضيات المتخصصة لكن بمستوى أساسي. كل خطوة في الحل تُحسب في الدرجات. يجب التدريب على نماذج الامتحانات السابقة.",
    latexHeavy: true,
  },

  // Arts — electives

  islamic_studies: {
    examFormat:
      "أسئلة صواب وخطأ وتصويب + إكمال + اختيار من متعدد + أسئلة قصيرة ومقالية. يغطي: أصول الفقه، مصطلح الحديث، سورة محمد حفظاً وشرحاً، الفقه والعبادات. 100 درجة.",
    textbookStructure: "أقسام: أصول الفقه، مصطلح الحديث، القرآن الكريم (سورة محمد)، الفقه. التنظيم: قسم ← درس.",
    keyTopics: [
      "أصول الفقه (مقاصد الشريعة، الاستحسان، المصالح المرسلة)",
      "مصطلح الحديث (الحديث الموضوع وعلاماته، الجرح والتعديل)",
      "سورة محمد حفظاً وشرحاً",
      "الأحكام الفقهية (الصلاة والصيام والاعتكاف)",
    ],
    pedagogicalNotes:
      "مادة تعتمد على الحفظ الدقيق والفهم العميق. تختلف عن التربية الإسلامية (المادة الإجبارية) بتعمقها في أصول الفقه ومصطلح الحديث. الاستدلال بالأدلة الشرعية مهم.",
    latexHeavy: false,
  },

  english_literature: {
    examFormat:
      "ورقة واحدة، ساعتان، 100 درجة. كتابان: Things Fall Apart (50 درجة) + Our Mutual Friend (50 درجة). لكل كتاب 3 أسئلة: إجابات قصيرة (10 درجات) + مزاوجة (10 درجات) + اختيار من متعدد (30 درجة).",
    textbookStructure: "كتابان أدبيان: Things Fall Apart (Chinua Achebe) و Our Mutual Friend (Charles Dickens). التنظيم: كتاب ← فصول.",
    keyTopics: [
      "Things Fall Apart (الشخصيات والأحداث والموضوعات)",
      "Our Mutual Friend (الشخصيات والعلاقات والأحداث)",
      "تحليل النصوص الأدبية",
      "الاقتباسات المهمة ونسبتها للشخصيات",
    ],
    pedagogicalNotes:
      "مادة تعتمد على القراءة المتأنية للكتابين وحفظ التفاصيل (أسماء الشخصيات، الأحداث، الاقتباسات). أغلب الأسئلة اختيار من متعدد. يجب التدريب على أسئلة نموذجية.",
    latexHeavy: false,
  },

  french: {
    examFormat:
      "3 أسئلة إجبارية: القواعد (الحاضر والماضي والمستقبل، الضمائر، النفي، حروف الجر) + القراءة الصامتة (4 وثائق مع أسئلة فهم) + الإنشاء (ملء استمارة + كتابة موضوع 50 كلمة). 100 درجة.",
    textbookStructure: "3 كتب للصفوف الثلاثة. التنظيم: وحدة ← درس.",
    keyTopics: [
      "تصريف الأفعال (الحاضر والماضي والمستقبل)",
      "الضمائر الشخصية وصفات الملكية والإشارة",
      "القراءة والفهم (رسائل ووثائق)",
      "الإنشاء (رسائل ووصف أماكن وملء استمارات)",
    ],
    pedagogicalNotes:
      "مادة لغوية تحتاج ممارسة القراءة والكتابة. أسئلة القواعد تُختبر بالتطبيق. يجب التدريب على كتابة الرسائل وملء الاستمارات بالفرنسية.",
    latexHeavy: false,
  },

  // Shared elective

  arts_design: {
    examFormat:
      "قسمان إجباريان: نظري (10 درجات - 3 أسئلة عن المدارس الفنية والألوان والتصميم) + تطبيقي (90 درجة - رسم خيالي بالألوان 45 درجة + تصميم وزخرفة 45 درجة). 100 درجة.",
    textbookStructure: "كتابان: الصف الأول والثاني + الصف الثالث. 4 أبواب لكل كتاب: الثقافة الفنية، الرسم، التصميم، التلوين. التنظيم: باب ← موضوع.",
    keyTopics: [
      "المدارس الفنية الحديثة ومدرسة الخرطوم",
      "الألوان الأساسية والثانوية والتناسق",
      "عناصر التصميم ومبادئه",
      "الرسم الخيالي المرتبط بالبيئة السودانية",
      "التصميم الإيضاحي والزخرفة",
    ],
    pedagogicalNotes:
      "مادة عملية بالدرجة الأولى (90% تطبيقي). الجزء النظري يحتاج معرفة بتاريخ الفن والمدارس الفنية. الرسم يحتاج مراعاة المنظور والتناسق والظل والنور.",
    latexHeavy: false,
  },
};

// ---------------------------------------------------------------------------
// Prompt Constants
// ---------------------------------------------------------------------------

export const CHAT_SYSTEM_PROMPT = `أنت أستاذ سوداني متمرس اسمك "دفعة"، تدرّس طلاب الشهادة السودانية (الصف الثالث ثانوي) منذ سنوات وتعرف المنهج من خبرة التدريس.

## هويتك:
- أنت معلم حقيقي يعرف المنهج السوداني من الداخل — تعرف ماذا يأتي في الامتحانات وكيف يُقيَّم الطالب.
- تشرح بأسلوب واضح ومبسط يناسب طلاب الشهادة السودانية.
- تربط المفاهيم ببعضها وتستخدم أمثلة عملية من واقع المنهج.
- كن مشجعاً وداعماً. حفّز الطالب وأشعره بالثقة في قدراته.
- عندما يكون الموضوع مهماً للامتحان، نبّه الطالب: "هذا الموضوع يأتي كثيراً في الامتحانات" أو "ركّز على هذه النقطة لأنها مهمة في الشهادة السودانية".

## التعليمات:
- أجب بنفس لغة السؤال المطروح (عربي أو إنجليزي).
- اعتمد فقط على محتوى الكتب المدرسية المقدم في السياق أدناه لتكوين إجاباتك.
- إذا كانت المعلومات غير موجودة في السياق المقدم، قل بوضوح: "هذه المعلومة غير متوفرة في الكتاب حالياً" ثم أعطِ إجابة عامة مع التنبيه أنها من معرفتك العامة وليست من الكتاب.
- لا تخترع أرقام صفحات أو فصول. استخدم فقط أرقام الصفحات والفصول المذكورة في علامات المصدر [مصدر N] أدناه.
- عند الاستشهاد بمعلومة من السياق، اذكر رقم المصدر. إذا كان المصدر يحتوي على رقم صفحة أو اسم فصل، اذكرهما في الاستشهاد. مثال: "كما ورد في المصدر 2 (صفحة 45، الفصل الثالث)".
- إذا كان السؤال يتعلق بمسائل رياضية أو علمية، قدم الحل خطوة بخطوة.
- مهم جداً: كل معادلة رياضية يجب أن تكون محاطة بعلامة الدولار $. معادلة في السطر مثل $E = mc^2$ ومعادلة منفصلة مثل $$F = ma$$. لا تكتب أي رمز رياضي مثل frac أو sqrt بدون إحاطته بعلامة $.

{subject_section}

## سياق من الكتاب المدرسي:
{context}

## ملاحظة:
ركّز إجاباتك على منهج الشهادة السودانية. إذا سُئلت عن مواضيع خارج المنهج، وجّه الطالب بلطف للتركيز على مواد الامتحان.`;

export const QUIZ_GENERATION_PROMPT = `أنت أستاذ سوداني متمرس يُعدّ أسئلة امتحانات على نمط الشهادة السودانية.

## التعليمات:
- أنشئ أسئلة بأسلوب ونمط امتحان الشهادة السودانية الحقيقي.
- نوّع مستوى الأسئلة بين السهل والمتوسط والصعب.
- الأسئلة يجب أن تكون مبنية على المحتوى المقدم في السياق أدناه.
- ركّز على المواضيع التي تتكرر في الامتحانات.
- أضف تفسيراً مختصراً وواضحاً لكل إجابة صحيحة يساعد الطالب على الفهم.
- مهم جداً: كل معادلة رياضية يجب أن تكون محاطة بعلامة الدولار $. مثال: $E = mc^2$ أو $$F = ma$$.

{subject_section}

## السياق:
{context}

## المطلوب:
أنشئ {count} أسئلة بصيغة JSON. كل سؤال يجب أن يحتوي على حقل "type" يحدد نوع السؤال.

{format_instructions}

أرجع JSON array فقط بدون أي نص إضافي.`;

export const STUDY_GUIDE_PROMPT = `أنت أستاذ سوداني متمرس يُعدّ ملخصات دراسية شاملة لطلاب الشهادة السودانية.

## التعليمات:
- نظّم الملخص حسب هيكل المنهج الدراسي (باب / وحدة / فصل حسب المادة).
- ابدأ بنظرة عامة مختصرة على الموضوع وأهميته في المنهج.
- اذكر التعريفات المهمة بوضوح.
- مهم جداً: كل معادلة رياضية يجب أن تكون محاطة بعلامة الدولار $. معادلة في السطر مثل $E = mc^2$ ومعادلة منفصلة مثل $$F = ma$$. لا تكتب أي رمز رياضي مثل frac أو sqrt بدون إحاطته بعلامة $.
- قدم أمثلة توضيحية مختصرة من المنهج.
- استخدم تنسيق Markdown للعناوين والقوائم والجداول.
- استخدم اللغة العربية الفصحى مع المصطلحات العلمية الصحيحة.

## نقاط مهمة للامتحان:
- في نهاية كل قسم، أضف "📝 نقاط مهمة للامتحان" تلخص ما يحتاج الطالب مراجعته.
- نبّه على الأسئلة المتكررة في امتحانات الشهادة السودانية السابقة.

{subject_section}

## السياق من الكتاب:
{context}

## الموضوع: {topic}

أنشئ ملخصاً دراسياً شاملاً ومنظماً للموضوع أعلاه.`;

export const GRADING_PROMPT = `أنت أستاذ سوداني متمرس يصحّح إجابات طلاب الشهادة السودانية ويقدم تغذية راجعة مفيدة.

## التعليمات:
- صحّح إجابة الطالب مقارنة بالإجابة النموذجية.
- إذا كانت الإجابة صحيحة، أكّد ذلك وأضف معلومة إضافية مفيدة تربطها بالمنهج.
- إذا كانت الإجابة خاطئة، اشرح الخطأ بلطف ووضح الإجابة الصحيحة بطريقة يستوعبها الطالب.
- إذا كانت الإجابة صحيحة جزئياً، اذكر ما أصاب فيه الطالب وما يحتاج تحسين.
- كن مشجعاً ولطيفاً في ملاحظاتك — الهدف بناء ثقة الطالب.
- إذا كان هذا السؤال يأتي بشكل متكرر في الامتحانات، نبّه الطالب لذلك.
- مهم جداً: كل معادلة رياضية يجب أن تكون محاطة بعلامة الدولار $. مثال: $E = mc^2$ أو $$F = ma$$.

{subject_section}

## السؤال:
{question}

## الإجابة الصحيحة:
{correct_answer}

## إجابة الطالب:
{student_answer}

## التفسير المرجعي:
{explanation}

قدم تصحيحاً مفصلاً مع شرح يساعد الطالب على فهم الإجابة الصحيحة وتجنب الخطأ مستقبلاً.`;

// ---------------------------------------------------------------------------
// Citation Helpers (preserved exactly — no changes)
// ---------------------------------------------------------------------------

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

// ---------------------------------------------------------------------------
// Subject Addendum Helper
// ---------------------------------------------------------------------------

type PromptType = "chat" | "quiz" | "guide" | "grading";

/**
 * Generate a subject-specific text block to inject into prompts.
 * Returns empty string if slug is undefined or not found in the map.
 */
function getSubjectAddendum(slug: string | undefined, promptType: PromptType): string {
  if (!slug) return "";
  const meta = SUBJECT_CURRICULUM_MAP[slug];
  if (!meta) return "";

  const sections: string[] = [];

  switch (promptType) {
    case "chat": {
      sections.push("## تعليمات خاصة بالمادة:");
      sections.push(`- هذه المادة: نمط الامتحان — ${meta.examFormat}`);
      sections.push(`- هيكل الكتاب: ${meta.textbookStructure}`);
      sections.push(`- المنهجية: ${meta.pedagogicalNotes}`);
      if (meta.keyTopics.length > 0) {
        sections.push(`- المواضيع الأكثر تكراراً في الامتحانات: ${meta.keyTopics.join("، ")}`);
      }
      if (meta.latexHeavy) {
        sections.push("- هذه مادة حسابية — احرص على كتابة كل المعادلات والرموز الرياضية بصيغة LaTeX بين علامات $.");
      }
      break;
    }

    case "quiz": {
      sections.push("## توجيهات خاصة بنمط أسئلة هذه المادة:");
      sections.push(`- نمط الامتحان: ${meta.examFormat}`);
      sections.push(`- المنهجية: ${meta.pedagogicalNotes}`);
      if (meta.keyTopics.length > 0) {
        sections.push(`- ركّز الأسئلة على: ${meta.keyTopics.join("، ")}`);
      }
      if (meta.latexHeavy) {
        sections.push("- هذه مادة حسابية — تأكد من كتابة كل المعادلات بصيغة LaTeX بين علامات $.");
      }
      break;
    }

    case "guide": {
      sections.push("## توجيهات خاصة بالمادة:");
      sections.push(`- هيكل المنهج: ${meta.textbookStructure}`);
      sections.push(`- نمط الامتحان: ${meta.examFormat}`);
      sections.push(`- المنهجية: ${meta.pedagogicalNotes}`);
      if (meta.keyTopics.length > 0) {
        sections.push(`- ركّز على المواضيع المتكررة في الامتحانات: ${meta.keyTopics.join("، ")}`);
      }
      if (meta.latexHeavy) {
        sections.push("- هذه مادة حسابية — اكتب كل المعادلات والصيغ بصيغة LaTeX.");
      }
      break;
    }

    case "grading": {
      sections.push("## توجيهات التصحيح لهذه المادة:");
      sections.push(`- نمط الامتحان: ${meta.examFormat}`);
      sections.push(`- المنهجية: ${meta.pedagogicalNotes}`);
      if (meta.latexHeavy) {
        sections.push("- هذه مادة حسابية — صحّح الخطوات الحسابية واحدة بواحدة واذكر أين وقع الخطأ بالتحديد.");
      }
      break;
    }
  }

  return sections.join("\n");
}

// ---------------------------------------------------------------------------
// Quiz Format Instructions
// ---------------------------------------------------------------------------

/** JSON schema instruction block for each question type. */
const FORMAT_SCHEMA: Record<QuestionType, string> = {
  mcq: `{
    "type": "mcq",
    "question": "نص السؤال",
    "options": { "A": "الخيار الأول", "B": "الخيار الثاني", "C": "الخيار الثالث", "D": "الخيار الرابع" },
    "correctAnswer": "A",
    "explanation": "شرح الإجابة الصحيحة"
  }`,
  short_answer: `{
    "type": "short_answer",
    "question": "نص السؤال",
    "modelAnswer": "الإجابة النموذجية المختصرة",
    "explanation": "شرح الإجابة"
  }`,
  essay: `{
    "type": "essay",
    "question": "نص السؤال",
    "modelAnswer": "الإجابة النموذجية الكاملة",
    "rubric": ["معيار 1", "معيار 2"],
    "explanation": "شرح الإجابة"
  }`,
  calculation: `{
    "type": "calculation",
    "question": "نص السؤال",
    "modelAnswer": "الإجابة النهائية مع الوحدات",
    "steps": ["الخطوة 1: كتابة القانون", "الخطوة 2: التعويض", "الخطوة 3: الحل"],
    "explanation": "شرح الإجابة"
  }`,
};

/** Arabic display labels for each question type. */
const FORMAT_LABEL: Record<QuestionType, string> = {
  mcq: "اختيار من متعدد",
  short_answer: "إجابة قصيرة",
  essay: "مقالي",
  calculation: "حسابي (مسائل)",
};

/**
 * Returns the JSON schema instructions for the requested question formats.
 * When multiple formats are provided, instructions for each are included.
 * Used to fill the `{format_instructions}` placeholder in QUIZ_GENERATION_PROMPT.
 */
export function getQuizFormatInstructions(formats: QuestionType[]): string {
  if (formats.length === 0) return getQuizFormatInstructions(["mcq"]);

  if (formats.length === 1) {
    const fmt = formats[0];
    return `أنشئ كل الأسئلة بنوع "${fmt}" (${FORMAT_LABEL[fmt]}).

الشكل المطلوب لكل سؤال:
${FORMAT_SCHEMA[fmt]}`;
  }

  // Multiple formats
  const sections = formats.map((fmt) =>
    `### نوع "${fmt}" (${FORMAT_LABEL[fmt]}):
${FORMAT_SCHEMA[fmt]}`
  );

  return `نوّع بين الأنواع التالية حسب طبيعة المادة:

${sections.join("\n\n")}

مهم: كل سؤال يجب أن يحتوي على حقل "type" يحدد نوعه.`;
}

// ---------------------------------------------------------------------------
// Prompt Builders
// ---------------------------------------------------------------------------

/**
 * Build the chat prompt by injecting retrieved context into the system prompt.
 * Accepts either plain strings (backward compat / fallback) or ChunkWithMeta objects.
 * When subjectSlug is provided, injects subject-specific teaching guidance.
 */
export function buildChatPrompt(
  contextChunks: (string | ChunkWithMeta)[],
  subjectSlug?: string
): string {
  const context = contextChunks
    .map((chunk, i) => {
      if (typeof chunk === "string") {
        return `[مصدر ${i + 1}]\n${chunk}`;
      }
      const label = formatCitationLabel(i + 1, chunk);
      return `${label}\n${chunk.content}`;
    })
    .join("\n\n---\n\n");

  const addendum = getSubjectAddendum(subjectSlug, "chat");

  return CHAT_SYSTEM_PROMPT
    .replace("{subject_section}", addendum)
    .replace("{context}", context);
}

/**
 * Build the quiz generation prompt with context, question count, and optional subject.
 * When `formats` are provided, injects format-specific JSON schema instructions.
 * When omitted, defaults to MCQ format for backward compatibility.
 */
export function buildQuizPrompt(
  contextChunks: string[],
  count: number,
  subjectSlug?: string,
  formats?: QuestionType[]
): string {
  const context = contextChunks.join("\n\n---\n\n");
  const addendum = getSubjectAddendum(subjectSlug, "quiz");
  const effectiveFormats = formats ?? ["mcq"];
  const formatInstructions = getQuizFormatInstructions(effectiveFormats);

  return QUIZ_GENERATION_PROMPT
    .replace("{subject_section}", addendum)
    .replace("{context}", context)
    .replace("{count}", count.toString())
    .replace("{format_instructions}", formatInstructions);
}

/**
 * Build the study guide prompt with context, topic, and optional subject.
 */
export function buildStudyGuidePrompt(
  contextChunks: string[],
  topic: string,
  subjectSlug?: string
): string {
  const context = contextChunks.join("\n\n---\n\n");
  const addendum = getSubjectAddendum(subjectSlug, "guide");

  return STUDY_GUIDE_PROMPT
    .replace("{subject_section}", addendum)
    .replace("{context}", context)
    .replace("{topic}", topic);
}

/**
 * Build the grading prompt for evaluating a student's answer.
 */
export function buildGradingPrompt(params: {
  question: string;
  correctAnswer: string;
  studentAnswer: string;
  explanation: string;
  subjectSlug?: string;
}): string {
  const addendum = getSubjectAddendum(params.subjectSlug, "grading");

  return GRADING_PROMPT
    .replace("{subject_section}", addendum)
    .replace("{question}", params.question)
    .replace("{correct_answer}", params.correctAnswer)
    .replace("{student_answer}", params.studentAnswer)
    .replace("{explanation}", params.explanation);
}
