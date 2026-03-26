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

  // Sciences path
  { id: "math", nameAr: "الرياضيات", nameEn: "Mathematics", path: "sciences", icon: "📐" },
  { id: "physics", nameAr: "الفيزياء", nameEn: "Physics", path: "sciences", icon: "⚡" },
  { id: "chemistry", nameAr: "الكيمياء", nameEn: "Chemistry", path: "sciences", icon: "🧪" },
  { id: "biology", nameAr: "الأحياء", nameEn: "Biology", path: "sciences", icon: "🧬" },

  // Arts path
  { id: "geography", nameAr: "الجغرافيا", nameEn: "Geography", path: "arts", icon: "🌍" },
  { id: "history", nameAr: "التاريخ", nameEn: "History", path: "arts", icon: "📜" },
  { id: "accounting", nameAr: "المحاسبة", nameEn: "Accounting", path: "arts", icon: "📊" },
  { id: "business", nameAr: "إدارة الأعمال", nameEn: "Business Administration", path: "arts", icon: "💼" },
];

export function getSubjectsForPath(path: AcademicPath): Subject[] {
  return SUBJECTS.filter((s) => s.path === path || s.path === "common");
}
