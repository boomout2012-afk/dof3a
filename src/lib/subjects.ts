import { createClient } from "@supabase/supabase-js";
import { SUBJECTS } from "./constants";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface SubjectRecord {
  id: string;       // UUID from Supabase
  nameAr: string;
  nameEn: string;
  path: string;     // "sciences" | "arts" | "common"
  icon: string | null;
}

// ---------------------------------------------------------------------------
// Slug → nameEn mapping (built once from the app constants)
// ---------------------------------------------------------------------------

/** Maps app slugs ("math", "physics") to their English display names. */
const SLUG_TO_NAME_EN: Record<string, string> = Object.fromEntries(
  SUBJECTS.map((s) => [s.id, s.nameEn])
);

// ---------------------------------------------------------------------------
// Module-level cache
// ---------------------------------------------------------------------------

let cachedSubjects: SubjectRecord[] | null = null;
let nameEnToId: Map<string, string> | null = null;

/**
 * Clears the in-memory subject cache.
 * Primarily useful for tests and hot-reload scenarios.
 */
export function clearSubjectCache(): void {
  cachedSubjects = null;
  nameEnToId = null;
}

// ---------------------------------------------------------------------------
// Internal Supabase client (service role — bypasses RLS)
// ---------------------------------------------------------------------------

function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for subject resolver"
    );
  }

  return createClient(url, key);
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

/**
 * Fetches all subjects from the Supabase `subjects` table and caches them
 * in a module-level variable so subsequent calls are free.
 */
export async function getSubjectsFromDB(): Promise<SubjectRecord[]> {
  if (cachedSubjects) return cachedSubjects;

  const supabase = createServiceClient();
  const { data, error } = await supabase
    .from("subjects")
    .select("id, name_ar, name_en, path, icon");

  if (error) {
    console.error("[subjects] Failed to fetch subjects from DB:", error.message);
    throw new Error(`Failed to fetch subjects: ${error.message}`);
  }

  cachedSubjects = (data ?? []).map((row) => ({
    id: row.id as string,
    nameAr: row.name_ar as string,
    nameEn: row.name_en as string,
    path: row.path as string,
    icon: (row.icon as string) ?? null,
  }));

  // Build the reverse lookup: nameEn (lowercased) → UUID
  nameEnToId = new Map(
    cachedSubjects.map((s) => [s.nameEn.toLowerCase(), s.id])
  );

  return cachedSubjects;
}

/**
 * Returns all subjects from cache (fetching once if needed).
 * Convenience wrapper that matches the task plan's API surface.
 */
export async function getAllSubjects(): Promise<SubjectRecord[]> {
  return getSubjectsFromDB();
}

/**
 * Resolves an app slug ("math", "physics") to its Supabase UUID.
 *
 * Resolution order:
 *  1. If `slug` is already a valid UUID (36 chars, dashes), return it as-is.
 *  2. Map slug → nameEn via SUBJECTS constants, then nameEn → UUID via DB cache.
 *
 * Returns `null` if the slug doesn't match any known subject.
 */
export async function resolveSubjectId(slug: string): Promise<string | null> {
  // Fast path: already a UUID
  if (isUUID(slug)) return slug;

  // Ensure the DB cache is populated
  await getSubjectsFromDB();

  // Map slug → nameEn from constants
  const nameEn = SLUG_TO_NAME_EN[slug];
  if (!nameEn) {
    console.warn(`[subjects] Unknown subject slug: "${slug}"`);
    return null;
  }

  // Look up the UUID via the cached name→id map
  const uuid = nameEnToId?.get(nameEn.toLowerCase()) ?? null;
  if (!uuid) {
    console.warn(
      `[subjects] No DB row for subject "${nameEn}" (slug: "${slug}")`
    );
  }
  return uuid;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Simple UUID v4 shape check (xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx). */
function isUUID(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
