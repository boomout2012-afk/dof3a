"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useRouter, usePathname } from "next/navigation";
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
  profile: UserProfile | null;
  subjects: Subject[];
  loading: boolean;
}

const UserProfileContext = createContext<UserProfileContextValue | null>(null);

export function UserProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();
  const supabase = createClient();

  useEffect(() => {
    let cancelled = false;

    async function fetchProfile() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          // Not authenticated — let Supabase auth middleware handle redirect
          setLoading(false);
          return;
        }

        const { data, error } = await supabase
          .from("profiles")
          .select(
            "id, full_name, academic_path, selected_subjects, language_preference"
          )
          .eq("id", user.id)
          .single();

        if (cancelled) return;

        if (error || !data) {
          console.error("[UserProfile] Failed to fetch profile:", error?.message);
          setLoading(false);
          return;
        }

        const selectedSubjects: string[] = data.selected_subjects ?? [];

        // Guard: incomplete onboarding → redirect to /onboarding
        if (selectedSubjects.length === 0) {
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
        setSubjects(getSubjectsForPath(academicPath));
      } catch (err) {
        console.error("[UserProfile] Unexpected error:", err);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchProfile();
    return () => {
      cancelled = true;
    };
    // pathname included so profile refreshes after onboarding completes and navigates back
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <UserProfileContext.Provider value={{ profile, subjects, loading }}>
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
