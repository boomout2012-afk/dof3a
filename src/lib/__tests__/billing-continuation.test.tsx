import React, { type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  states: [] as unknown[], cursor: 0, effects: [] as (() => unknown)[],
  replace: vi.fn(), fetch: vi.fn(),
}));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const slot = mocks.cursor++;
    if (!(slot in mocks.states)) mocks.states[slot] = initial;
    return [mocks.states[slot], (value: unknown) => { mocks.states[slot] = value; }];
  },
  useEffect: (effect: () => unknown) => { mocks.effects.push(effect); },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
import SignupPage from "@/app/auth/signup/page";
import OnboardingPage from "@/app/onboarding/page";

beforeEach(() => {
  mocks.states = []; mocks.cursor = 0; mocks.effects = [];
  mocks.replace.mockReset(); mocks.fetch.mockReset();
  vi.stubGlobal("React", React);
  vi.stubGlobal("window", { location: { search: "" } });
  vi.stubGlobal("fetch", mocks.fetch);
});
afterEach(() => vi.unstubAllGlobals());

function links(node: ReactNode): string[] {
  return React.Children.toArray(node).flatMap(child => {
    if (!React.isValidElement<{ href?: string; children?: ReactNode }>(child)) return [];
    return [...(child.props.href ? [child.props.href] : []), ...links(child.props.children)];
  });
}

describe("billing continuation through account setup", () => {
  it.each([
    ["?next=/billing", "/auth/login?next=/billing"],
    ["", "/auth/login"],
    ["?next=https://evil.example", "/auth/login"],
  ])("preserves only the allowed billing destination in signup's login link: %s", (search, expected) => {
    window.location.search = search;
    SignupPage();
    mocks.effects.forEach(effect => effect());
    mocks.cursor = 0;
    expect(links(SignupPage())).toContain(expected);
  });

  it.each([
    ["?next=/billing", "/billing"],
    ["?edit=true", "/settings#study-subjects"],
    ["?next=//evil.example", "/settings#study-subjects"],
  ])("preserves only billing intent when setup is already complete: %s", async (search, expected) => {
    window.location.search = search;
    mocks.fetch.mockResolvedValue(Response.json({ role: null, profile: { selected_subjects: ["math"] } }));
    OnboardingPage();
    mocks.effects.forEach(effect => effect());
    await vi.waitFor(() => expect(mocks.replace).toHaveBeenCalledWith(expected));
    expect(mocks.fetch).toHaveBeenCalledOnce();
  });
});
