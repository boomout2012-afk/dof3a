import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import StudyLayout from "@/components/layout/StudyLayout";
import StudyLoading from "@/components/layout/StudyLoading";
import QuizReviewMonitor from "@/components/quiz/QuizReviewMonitor";
import { UserProfileProvider } from "@/contexts/UserProfileContext";
import { loadAccountIdentity } from "@/lib/profile/server";

async function AuthenticatedStudyLayout({ children }: { children: ReactNode }) {
  const result = await loadAccountIdentity();
  if (result.status === "unauthorized") redirect("/auth/login");
  const identity = result.status === "ready" ? result.identity : null;
  if (identity && !identity.role && !identity.profile?.selected_subjects?.length) {
    redirect("/onboarding");
  }
  return (
    <UserProfileProvider key={identity?.id ?? "unavailable"} initialIdentity={identity}>
      <StudyLayout><QuizReviewMonitor />{children}</StudyLayout>
    </UserProfileProvider>
  );
}

export default function AuthenticatedLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<StudyLoading />}>
      <AuthenticatedStudyLayout>{children}</AuthenticatedStudyLayout>
    </Suspense>
  );
}
