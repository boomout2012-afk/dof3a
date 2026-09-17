"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import {
  getSubjectsForPath,
  type AcademicPath,
  type Subject,
} from "@/lib/constants";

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

export function UserProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [isAdminPreview, setIsAdminPreview] = useState(false);
  const router = useRouter();
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let redirecting = false;
    const controller = new AbortController();
    setLoading(true);
    setError(false);

    async function fetchProfile() {
      try {
        const response = await fetch("/api/profile", {
          cache: "no-store",
          signal: controller.signal,
        });
        if (response.status === 401) {
          router.replace("/auth/login");
          return;
        }
        if (!response.ok) throw new Error("تعذّر تحميل الحساب");
        const identity = await response.json();
        if (cancelled) return;
        if (identity.role) {
          if (
            new URLSearchParams(window.location.search).get("preview") !==
            "student"
          ) {
            redirecting = true;
            router.replace("/admin");
            return;
          }
          setIsAdminPreview(true);
          setProfile({
            id: identity.id,
            fullName: identity.name || "معاينة الطالب",
            academicPath: "sciences",
            selectedSubjects: [],
            languagePreference: "ar",
          });
          setSubjects(getSubjectsForPath("sciences"));
          return;
        }
        const data = identity.profile;
        if (!data) throw new Error("تعذّر تحميل الملف الشخصي");

        const selectedSubjects: string[] = data.selected_subjects ?? [];

        if (selectedSubjects.length === 0) {
          redirecting = true;
          router.push("/onboarding");
          // Keep loading true so children don't flash unfiltered content
          return;
        }

        const academicPath = data.academic_path as AcademicPath;
        const userProfile: UserProfile = {
          id: data.id,
          fullName: data.full_name,
          academicPath,
          selectedSubjects,
          languagePreference: data.language_preference as "ar" | "en",
        };

        setProfile(userProfile);
        setSubjects(
          getSubjectsForPath(academicPath).filter((subject) =>
            selectedSubjects.includes(subject.id),
          ),
        );
      } catch (err) {
        if (!cancelled) {
          setError(true);
          console.error("[UserProfile] Unexpected error:", err);
        }
      } finally {
        if (!cancelled && !redirecting) {
          setLoading(false);
        }
      }
    }

    fetchProfile();
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [router, attempt]);

  if (error)
    return (
      <div role="alert" className="m-auto p-8 text-center text-text-primary">
        <p>تعذّر تحميل حسابك. تحقق من الاتصال وحاول تاني.</p>
        <button
          className="btn-gradient mt-4 rounded-xl px-5 py-3"
          onClick={() => setAttempt((value) => value + 1)}
        >
          إعادة المحاولة
        </button>
      </div>
    );

  return (
    <UserProfileContext.Provider
      value={{ profile, subjects, loading, isAdminPreview }}
    >
      {children}
    </UserProfileContext.Provider>
  );
}

export function useProfile(): UserProfileContextValue {
  const ctx = useContext(UserProfileContext);
  if (!ctx) {
    throw new Error("useProfile must be used within a <UserProfileProvider>");
  }
  return ctx;
}
