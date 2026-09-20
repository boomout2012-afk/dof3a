// A per-tab display preference, never evidence of identity or administrator access.
const preferencePrefix = "dof3a:student-preview:";
const preferenceKey = (userId: string) => `${preferencePrefix}${userId}`;

export function hasStudentPreviewPreference(userId: string): boolean {
  try {
    return window.sessionStorage.getItem(preferenceKey(userId)) === "1";
  } catch {
    return false;
  }
}

export function rememberStudentPreviewPreference(userId: string): void {
  try {
    window.sessionStorage.setItem(preferenceKey(userId), "1");
  } catch {
    // Explicit preview still works while mounted if browser storage is blocked.
  }
}

export function clearStudentPreviewPreference(userId: string): void {
  try {
    window.sessionStorage.removeItem(preferenceKey(userId));
  } catch {
    // A display preference must never prevent leaving preview or signing out.
  }
}

export function clearStudentPreviewPreferences(): void {
  try {
    const storage = window.sessionStorage;
    for (let index = storage.length - 1; index >= 0; index--) {
      const key = storage.key(index);
      if (key?.startsWith(preferencePrefix)) storage.removeItem(key);
    }
  } catch {
    // This preference must not block successful logout when storage is disabled.
  }
}
