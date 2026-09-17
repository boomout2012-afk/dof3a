"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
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

  useEffect(() => {
    let cancelled = false;
    let redirecting = false;
    const supabase = createClient();
    setLoading(true);

    async function fetchProfile() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (cancelled) return;

        if (!user) {
          // Not authenticated — let Supabase auth middleware handle redirect
          setLoading(false);
          return;
        }

        const response = await fetch("/api/admin/session", {
          cache: "no-store",
        });
        if (!response.ok) throw new Error("تعذّر التحقق من الحساب");
        const identity = await response.json();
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
            id: user.id,
            fullName: user.user_metadata?.full_name || "معاينة الطالب",
            academicPath: "sciences",
            selectedSubjects: [],
            languagePreference: "ar",
          });
          setSubjects(getSubjectsForPath("sciences"));
          return;
        }
        const { data, error } = await supabase
          .from("profiles")
          .select(
            "id, full_name, academic_path, selected_subjects, language_preference",
          )
          .eq("id", user.id)
          .single();

        if (cancelled) return;

        if (error || !data) {
          console.error(
            "[UserProfile] Failed to fetch profile:",
            error?.message,
          );
          setLoading(false);
          return;
        }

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
        setSubjects(selectedSubjects.length ? getSubjectsForPath(academicPath) : []);
      } catch (err) {
        console.error("[UserProfile] Unexpected error:", err);
      } finally {
        if (!cancelled && !redirecting) {
          setLoading(false);
        }
      }
    }

    fetchProfile();
    return () => {
      cancelled = true;
    };
  }, [router]);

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
