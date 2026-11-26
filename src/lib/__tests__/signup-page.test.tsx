import React, { type FormEvent, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  states: [] as unknown[], cursor: 0, effects: [] as (() => void)[],
  signUp: vi.fn(), push: vi.fn(),
}));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const slot = mocks.cursor++;
    if (!(slot in mocks.states)) mocks.states[slot] = initial;
    return [mocks.states[slot], (value: unknown) => { mocks.states[slot] = value; }];
  },
  useEffect: (effect: () => void) => { mocks.effects.push(effect); },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: mocks.push }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({ auth: { signUp: mocks.signUp } }) }));
import SignupPage from "@/app/auth/signup/page";

type Props = {
  children?: ReactNode; id?: string; role?: string; href?: string;
  type?: string; disabled?: boolean; value?: string;
  onChange?: (event: { target: { value: string } }) => void;
  onClick?: () => void; onSubmit?: (event: FormEvent) => Promise<void>;
};
function nodes(node: ReactNode): ReactElement<Props>[] {
  return React.Children.toArray(node).flatMap(child => React.isValidElement<Props>(child)
    ? [child, ...nodes(child.props.children)] : []);
}
function textContent(node: ReactNode): string {
  return React.Children.toArray(node).map(child => React.isValidElement<Props>(child)
    ? textContent(child.props.children) : String(child)).join("");
}
function render() { mocks.cursor = 0; return SignupPage(); }
function form() {
  const tree = render();
  return nodes(tree).find(node => node.type === "form")!;
}
function fill(password = "demo-password") {
  const fields = nodes(render());
  for (const [id, value] of [["full-name", "طالب تجريبي"], ["email", "student@example.test"], ["password", password]]) {
    fields.find(node => node.props.id === id)!.props.onChange!({ target: { value } });
  }
}
async function submit() {
  fill();
  await form().props.onSubmit!({ preventDefault: vi.fn() } as unknown as FormEvent);
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.states = []; mocks.cursor = 0; mocks.effects = [];
  vi.stubGlobal("React", React);
  vi.stubGlobal("window", { location: { search: "" } });
  mocks.signUp.mockResolvedValue({ data: { session: null }, error: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("signup email confirmation", () => {
  it("rejects nine characters and submits a ten-character password", async () => {
    fill("test1234🦊");
    await form().props.onSubmit!({ preventDefault: vi.fn() } as unknown as FormEvent);
    expect(mocks.signUp).not.toHaveBeenCalled();
    expect(textContent(render())).toContain("10 أحرف على الأقل");
    fill("test12345🦊");
    await form().props.onSubmit!({ preventDefault: vi.fn() } as unknown as FormEvent);
    expect(mocks.signUp).toHaveBeenCalledOnce();
  });

  it("shows confirmation instructions instead of protected onboarding when signup returns no session", async () => {
    await submit();
    expect(mocks.signUp).toHaveBeenCalledWith({ email: "student@example.test", password: "demo-password", options: { data: { full_name: "طالب تجريبي" } } });
    expect(mocks.push).not.toHaveBeenCalled();
    const rendered = nodes(render());
    expect(rendered.some(node => node.props.role === "status")).toBe(true);
    expect(rendered.some(node => node.type === "form")).toBe(false);
    expect(textContent(render())).toContain("student@example.test");
    expect(textContent(render())).toContain("راجع مجلد البريد غير المرغوب فيه");
  });

  it.each([["", "/auth/login"], ["?next=/billing", "/auth/login?next=/billing"]])("preserves the login destination after email confirmation: %s", async (search, destination) => {
    window.location.search = search;
    render(); mocks.effects.forEach(effect => effect());
    await submit();
    expect(nodes(render()).some(node => node.props.href === destination)).toBe(true);
  });

  it.each([["", "/onboarding"], ["?next=/billing", "/onboarding?next=/billing"]])("continues to onboarding when signup immediately establishes a session: %s", async (search, destination) => {
    window.location.search = search;
    mocks.signUp.mockResolvedValue({ data: { session: { access_token: "synthetic" } }, error: null });
    await submit();
    expect(mocks.push).toHaveBeenCalledWith(destination);
    expect(nodes(render()).some(node => node.props.role === "status")).toBe(false);
  });

  it("keeps the form available after a rejected signup", async () => {
    mocks.signUp.mockResolvedValue({ data: { session: null }, error: { message: "Signup unavailable" } });
    await submit();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(nodes(render()).find(node => node.props.role === "alert")?.props.children).toBe("Signup unavailable");
    expect(nodes(render()).find(node => node.props.type === "submit")?.props.disabled).toBe(false);
  });

  it("clears loading after transport errors so signup can be retried", async () => {
    mocks.signUp.mockRejectedValue(new TypeError("fetch failed"));
    await submit();
    expect(mocks.push).not.toHaveBeenCalled();
    expect(nodes(render()).find(node => node.props.role === "alert")?.props.children).toContain("تعذر الاتصال");
    expect(nodes(render()).find(node => node.props.type === "submit")?.props.disabled).toBe(false);
  });

  it("allows correcting the email after confirmation instructions without retaining the password", async () => {
    await submit();
    nodes(render()).find(node => node.type === "button")!.props.onClick!();
    expect(form()).toBeDefined();
    expect(nodes(render()).find(node => node.props.id === "email")?.props.value).toBe("student@example.test");
    expect(nodes(render()).find(node => node.props.id === "password")?.props.value).toBe("");
  });
});
