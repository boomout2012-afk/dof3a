"use client";

import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import {
  getSubjectsForPath,
  type AcademicPath,
  type Subject,
} from "@/lib/constants";
import type { AccountIdentity } from "@/lib/profile/types";
import StudyLoading from "@/components/layout/StudyLoading";

export interface UserProfile {
  id: string;
  fullName: string;
  academicPath: AcademicPath;
  selectedSubjects: string[];
  languagePreference: "ar" | "en";
}

interface UserProfileContextValue {
  isAdminPreview: boolean;
  profile: UserProfile | null;
  subjects: Subject[];
  loading: boolean;
}

const UserProfileContext = createContext<UserProfileContextValue | null>(null);

export function UserProfileProvider({
  initialIdentity,
  children,
}: {
  initialIdentity: AccountIdentity | null;
  children: ReactNode;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const pathname = usePathname();
  // Keep preview active across links within the mounted study layout, just as
  // before. Its initial value is available during both SSR and hydration.
  const [previewEnabled] = useState(() => searchParams.get("preview") === "student");
  const [recoveredIdentity, setRecoveredIdentity] = useState<AccountIdentity | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [unauthorized, setUnauthorized] = useState(false);
  const pendingRequest = useRef<AbortController | null>(null);
  const identity = initialIdentity ?? recoveredIdentity;
  const isAdminPreview = Boolean(identity?.role && previewEnabled);
  const destination = unauthorized ? "/auth/login"
    : identity?.role && !previewEnabled ? "/admin"
    : identity && !identity.role && !identity.profile?.selected_subjects?.length ? (pathname === "/billing" ? "/onboarding?next=/billing" : "/onboarding")
    : null;

  useEffect(() => {
    if (destination) router.replace(destination);
  }, [destination, router]);

  useEffect(() => () => {
    pendingRequest.current?.abort();
    pendingRequest.current = null;
  }, []);

  async function retryProfile() {
    pendingRequest.current?.abort();
    const controller = new AbortController();
    pendingRequest.current = controller;
    setRetrying(true);
    const timeout = window.setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("/api/profile", { cache: "no-store", signal: controller.signal });
      if (controller.signal.aborted) return;
      if (response.status === 401) {
        setUnauthorized(true);
        return;
      }
      if (!response.ok) throw new Error("Profile unavailable");
      const nextIdentity: AccountIdentity = await response.json();
      if (!nextIdentity.role && !nextIdentity.profile) throw new Error("Profile unavailable");
      if (!controller.signal.aborted) setRecoveredIdentity(nextIdentity);
    } catch {
      // Keep the recoverable error state; never render unfiltered study content.
    } finally {
      window.clearTimeout(timeout);
      if (pendingRequest.current === controller) {
        pendingRequest.current = null;
        setRetrying(false);
      }
    }
  }

  if (destination || retrying) return <StudyLoading />;
  if (!identity) {
    return (
      <div role="alert" className="m-auto p-8 text-center text-text-primary">
        <p>تعذّر تحميل حسابك. تحقق من الاتصال وحاول تاني.</p>
        <button className="btn-gradient mt-4 rounded-xl px-5 py-3" onClick={() => void retryProfile()}>
          إعادة المحاولة
        </button>
      </div>
    );
  }

  const data = identity.profile;
  const academicPath = isAdminPreview ? "sciences" : data!.academic_path as AcademicPath;
  const selectedSubjects = isAdminPreview ? [] : data!.selected_subjects ?? [];
  const profile: UserProfile = isAdminPreview ? {
    id: identity.id,
    fullName: identity.name || "معاينة الطالب",
    academicPath,
    selectedSubjects,
    languagePreference: "ar",
  } : {
    id: data!.id,
    fullName: data!.full_name,
    academicPath,
    selectedSubjects,
    languagePreference: data!.language_preference as "ar" | "en",
  };
  const subjects = getSubjectsForPath(academicPath).filter((subject) =>
    isAdminPreview || selectedSubjects.includes(subject.id),
  );

  return (
    <UserProfileContext.Provider value={{ profile, subjects, loading: false, isAdminPreview }}>
      {children}
    </UserProfileContext.Provider>
  );
}

export function useProfile(): UserProfileContextValue {
  const ctx = useContext(UserProfileContext);
  if (!ctx) throw new Error("useProfile must be used within a <UserProfileProvider>");
  return ctx;
}
