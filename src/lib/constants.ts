export const APP_NAME = "دفعة";
export const APP_NAME_EN = "Dof3a";

export type AcademicPath = "sciences" | "arts";

export interface Subject {
  id: string;
  nameAr: string;
  nameEn: string;
  path: AcademicPath | "common";
  icon: string;
}

export const SUBJECTS: Subject[] = [
  // Common subjects (both paths)
  { id: "arabic", nameAr: "اللغة العربية", nameEn: "Arabic Language", path: "common", icon: "📖" },
  { id: "english", nameAr: "اللغة الإنجليزية", nameEn: "English Language", path: "common", icon: "🔤" },
  { id: "islamic", nameAr: "التربية الإسلامية", nameEn: "Islamic Studies", path: "common", icon: "🕌" },

  // Sciences path — mandatory
  { id: "math", nameAr: "الرياضيات المتخصصة", nameEn: "Mathematics", path: "sciences", icon: "📐" },
  { id: "physics", nameAr: "الفيزياء", nameEn: "Physics", path: "sciences", icon: "⚡" },
  { id: "chemistry", nameAr: "الكيمياء", nameEn: "Chemistry", path: "sciences", icon: "🧪" },
  // Sciences path — electives (student picks one)
  { id: "biology", nameAr: "الأحياء", nameEn: "Biology", path: "sciences", icon: "🧬" },
  { id: "computer_science", nameAr: "علوم الحاسوب", nameEn: "Computer Science", path: "sciences", icon: "💻" },
  { id: "engineering", nameAr: "العلوم الهندسية", nameEn: "Engineering", path: "sciences", icon: "🔧" },
  { id: "family_science", nameAr: "العلوم الأسرية", nameEn: "Family Science", path: "sciences", icon: "🏠" },

  // Arts path — mandatory
  { id: "math_basic", nameAr: "الرياضيات الأساسية", nameEn: "Basic Mathematics", path: "arts", icon: "📐" },
  { id: "geography", nameAr: "الجغرافيا", nameEn: "Geography", path: "arts", icon: "🌍" },
  { id: "history", nameAr: "التاريخ", nameEn: "History", path: "arts", icon: "📜" },
  // Arts path — electives (student picks one)
  { id: "islamic_studies", nameAr: "الدراسات الإسلامية", nameEn: "Islamic Studies Advanced", path: "arts", icon: "📗" },
  { id: "english_literature", nameAr: "الأدب الإنجليزي", nameEn: "English Literature", path: "arts", icon: "📚" },
  { id: "french", nameAr: "اللغة الفرنسية", nameEn: "French", path: "arts", icon: "🇫🇷" },

  // Shared elective (both paths can pick)
  { id: "arts_design", nameAr: "الفنون والتصميم", nameEn: "Arts & Design", path: "common", icon: "🎨" },
];

export function getSubjectsForPath(path: AcademicPath): Subject[] {
  return SUBJECTS.filter((s) => s.path === path || s.path === "common");
}
