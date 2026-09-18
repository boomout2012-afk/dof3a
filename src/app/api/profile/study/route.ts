import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth/require-auth";
import { validateStudyChoices } from "@/lib/profile/study-choices";

const choices = z.object({ academicPath: z.enum(["sciences", "arts"]), selectedSubjects: z.array(z.string().max(80)).min(1).max(30) }).strict();
export async function PATCH(req: NextRequest) {
  if (req.headers.get("origin") !== req.nextUrl.origin) return NextResponse.json({ message: "طلب غير صالح." }, { status: 403 });
  const auth = await requireAuth();
  if (auth.error) return auth.error;
  const input = choices.safeParse(await req.json().catch(() => null));
  if (!input.success) return NextResponse.json({ message: "اختر مسارك ومادة واحدة على الأقل." }, { status: 400 });
  const { data: current, error } = await auth.supabase.from("profiles").select("academic_path,selected_subjects").eq("id", auth.user.id).single();
  if (error || !current) return NextResponse.json({ message: "تعذّر تحميل اختياراتك. حاول مجدداً." }, { status: 503 });
  const subjects = [...new Set(input.data.selectedSubjects)];
  const invalid = validateStudyChoices(current, input.data.academicPath, subjects);
  if (invalid) return NextResponse.json({ message: invalid }, { status: 409 });
  // RLS scopes this write to the signed-in student. The trigger also prevents
  // concurrent changes and direct Data API requests from bypassing the lock.
  const saved = await auth.supabase.from("profiles").update({ academic_path: input.data.academicPath, selected_subjects: subjects })
    .eq("id", auth.user.id).select("id").single();
  if (saved.error || !saved.data) return NextResponse.json({ message: "تعذّر حفظ المواد. مسارك وموادك السابقة ثابتة؛ أعد تحميل الصفحة وحاول تاني." }, { status: 409 });
  return NextResponse.json({ saved: true }, { headers: { "Cache-Control": "private, no-store" } });
}
