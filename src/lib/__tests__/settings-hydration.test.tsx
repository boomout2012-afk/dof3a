import React, { type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  theme: undefined as string | undefined, setTheme: vi.fn(),
  states: [] as unknown[], cursor: 0, effects: [] as (() => void)[],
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
vi.mock("next-themes", () => ({ useTheme: () => ({ theme: mocks.theme, setTheme: mocks.setTheme }) }));
vi.mock("@/contexts/UserProfileContext", () => ({
  useProfile: () => ({ profile: { fullName: "Student", academicPath: "sciences" }, subjects: [] }),
}));
vi.mock("@/lib/supabase/client", () => ({ createClient: () => ({}) }));
vi.mock("@/components/settings/StudySubjects", () => ({ StudySubjects: () => null }));

import SettingsPage from "@/app/(authenticated)/settings/page";

type ThemeProps = { children?: ReactNode; label?: string; active?: boolean; onClick?: () => void };
function themeOptions(node: ReactNode): ReactElement<ThemeProps>[] {
  return React.Children.toArray(node).flatMap(child => {
    if (!React.isValidElement<ThemeProps>(child)) return [];
    return [...(typeof child.props.active === "boolean" ? [child] : []), ...themeOptions(child.props.children)];
  });
}
function render() {
  mocks.cursor = 0;
  return SettingsPage();
}

beforeEach(() => {
  mocks.theme = undefined; mocks.states = []; mocks.cursor = 0; mocks.effects = [];
  mocks.setTheme.mockReset();
  vi.stubGlobal("React", React);
  vi.useFakeTimers();
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("settings theme hydration", () => {
  it.each(["light", "dark", "system"])("matches server HTML on the first client render with saved %s theme", theme => {
    const serverHTML = renderToStaticMarkup(render());
    // next-themes cannot know localStorage on the server, but can on the client.
    mocks.theme = theme;
    const clientHTML = renderToStaticMarkup(render());
    expect(clientHTML).toBe(serverHTML);
    expect(themeOptions(render()).every(option => !option.props.active)).toBe(true);

    mocks.effects.splice(0).forEach(effect => effect());
    const options = themeOptions(render());
    expect(options.map(option => option.props.active)).toEqual([
      theme === "light", theme === "dark", theme === "system",
    ]);
  });

  it("keeps theme selection functional after mounting", () => {
    render();
    mocks.effects.splice(0).forEach(effect => effect());
    themeOptions(render())[1].props.onClick!();
    expect(mocks.setTheme).toHaveBeenCalledWith("dark");
    mocks.theme = "dark";
    expect(themeOptions(render())[1].props.active).toBe(true);
  });
});
