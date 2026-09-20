import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AccountIdentity } from "@/lib/profile/types";

const navigation = vi.hoisted(() => ({ search: "", replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
  useRouter: () => ({ replace: navigation.replace }),
  useSearchParams: () => new URLSearchParams(navigation.search),
}));
import { UserProfileProvider, useProfile } from "@/contexts/UserProfileContext";

const student: AccountIdentity = {
  id: "student-one", name: "طالب", role: null,
  profile: { id: "student-one", full_name: "طالب", academic_path: "sciences", selected_subjects: ["math"], language_preference: "ar" },
};
function ProtectedContent() {
  const { profile, subjects, isAdminPreview, loading } = useProfile();
  return React.createElement("main", null, JSON.stringify({ profile, subjects: subjects.map(subject => subject.id), isAdminPreview, loading }));
}
function render(identity: AccountIdentity | null) {
  return renderToStaticMarkup(
    <UserProfileProvider initialIdentity={identity}><ProtectedContent /></UserProfileProvider>,
  );
}

beforeEach(() => {
  navigation.search = "";
  vi.stubGlobal("React", React);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected profile fetch during bootstrap"); }));
});
afterEach(() => vi.unstubAllGlobals());

describe("server-seeded study profile", () => {
  it("renders the selected student content in the first HTML without a browser profile request", () => {
    const html = render(student);
    expect(html).toContain("<main>");
    expect(html).toContain("student-one");
    expect(html).toContain("math");
    expect(html).not.toContain("جارِ تجهيز");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("withholds protected content and offers retry when identity is unavailable", () => {
    const html = render(null);
    expect(html).toContain('role="alert"');
    expect(html).toContain("إعادة المحاولة");
    expect(html).not.toContain("<main>");
  });
  it("withholds student content before onboarding", () => {
    expect(render({ ...student, profile: { ...student.profile!, selected_subjects: [] } })).not.toContain("<main>");
  });
  it("withholds student content for an administrator without an explicit preview", () => {
    expect(render({ ...student, role: "owner", profile: null })).not.toContain("<main>");
  });
  it("does not read browser preview storage during SSR or the matching initial render", () => {
    const read = vi.fn(() => "1");
    vi.stubGlobal("window", { sessionStorage: { getItem: read } });
    expect(render({ ...student, role: "owner", profile: null })).not.toContain("<main>");
    expect(read).not.toHaveBeenCalled();
  });
  it("never grants student preview from a query or stored marker without a current administrator role", () => {
    navigation.search = "preview=student";
    vi.stubGlobal("window", { sessionStorage: { getItem: vi.fn(() => "1") } });
    const html = render(student);
    expect(html).toContain("isAdminPreview&quot;:false");
    expect(html).not.toContain("physics");
  });
  it("renders administrator preview without a student profile or subject selection", () => {
    navigation.search = "preview=student";
    const html = render({ ...student, role: "owner", profile: null });
    expect(html).toContain("<main>");
    expect(html).toContain("isAdminPreview&quot;:true");
    expect(html).toContain("physics");
    expect(fetch).not.toHaveBeenCalled();
  });
});
