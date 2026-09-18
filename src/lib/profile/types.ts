import type { AdminRole } from "@/lib/admin/permissions";

/** Only these account fields are sent to the study layout and profile API. */
export interface AccountIdentity {
  id: string;
  name: string;
  role: AdminRole | null;
  profile: {
    id: string;
    full_name: string;
    academic_path: string;
    selected_subjects: string[] | null;
    language_preference: string;
  } | null;
}

export type AccountIdentityResult =
  | { status: "ready"; identity: AccountIdentity }
  | { status: "unauthorized" }
  | { status: "unavailable" };
