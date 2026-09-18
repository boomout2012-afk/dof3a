import { getSubjectsForPath, type AcademicPath } from "@/lib/constants";

export function validateStudyChoices(current: { academic_path: string; selected_subjects: string[] | null }, path: AcademicPath, subjects: string[]) {
  const existing = current.selected_subjects || [];
  if (existing.length && path !== current.academic_path) return "المسار الدراسي ثابت بعد الإعداد الأول. يمكنك إضافة مواد من مسارك فقط.";
  if (existing.some(id => !subjects.includes(id))) return "يمكنك إضافة مواد جديدة مع الاحتفاظ بموادك الحالية.";
  const allowed = getSubjectsForPath(path).map(subject => subject.id);
  if (subjects.some(id => !allowed.includes(id) && !existing.includes(id))) return "اختر مواد من مسارك الدراسي فقط.";
  return null;
}
