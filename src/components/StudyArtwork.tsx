import { BookOpen, Check, MessageCircle, Sparkles, Star } from "lucide-react";

export default function StudyArtwork({
  compact = false,
}: {
  compact?: boolean;
}) {
  return (
    <div
      className={`study-art ${compact ? "study-art-compact" : ""}`}
      aria-hidden="true"
    >
      <div className="art-orbit" />
      <Star className="art-star art-star-one" fill="currentColor" />
      <Sparkles className="art-star art-star-two" />
      <div className="art-note art-note-back">
        <BookOpen size={32} />
        <span>خطوة بخطوة</span>
        <span className="art-note-line" />
        <span className="art-note-line short" />
      </div>
      <div className="art-notebook">
        <div className="notebook-binding">
          {Array.from({ length: 7 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <div className="flex items-center justify-between text-sm">
          <span className="font-bold">مذاكرتي اليوم</span>
          <span className="art-stamp">دفعة</span>
        </div>
        <h3>
          كل سؤال،
          <br />
          <span>بداية فهم جديد.</span>
        </h3>
        <div className="notebook-equation" dir="ltr">
          F = m × a <span>✓</span>
        </div>
        <div className="notebook-task">
          <span>
            <Check size={14} />
          </span>
          أفهم الفكرة
        </div>
        <div className="notebook-task">
          <span>
            <Check size={14} />
          </span>
          أجرّب بنفسي
        </div>
        <div className="notebook-task">
          <span className="empty" />
          أراجع وأتقدم
        </div>
      </div>
      <div className="art-note art-note-front">
        <MessageCircle size={22} />
        <div>
          <strong>السؤال الصعب؟</strong>
          <span>نحلّه سوا!</span>
        </div>
        <span className="art-smile">✦</span>
      </div>
    </div>
  );
}
