import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearStudentPreviewPreference,
  clearStudentPreviewPreferences,
  hasStudentPreviewPreference,
  rememberStudentPreviewPreference,
} from "../student-preview";

let values: Map<string, string>;
beforeEach(() => {
  values = new Map();
  vi.stubGlobal("window", {
    sessionStorage: {
      get length() { return values.size; },
      key: (index: number) => [...values.keys()][index] ?? null,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

describe("student preview display preference", () => {
  it("remembers only the selected account in this tab", () => {
    expect(hasStudentPreviewPreference("admin-one")).toBe(false);
    rememberStudentPreviewPreference("admin-one");
    expect(hasStudentPreviewPreference("admin-one")).toBe(true);
    expect(hasStudentPreviewPreference("admin-two")).toBe(false);
    expect([...values.entries()]).toEqual([["dof3a:student-preview:admin-one", "1"]]);
  });
  it("explicit exit clears that account without changing unrelated storage", () => {
    rememberStudentPreviewPreference("admin-one");
    rememberStudentPreviewPreference("admin-two");
    values.set("other-preference", "keep");
    clearStudentPreviewPreference("admin-one");
    expect(hasStudentPreviewPreference("admin-one")).toBe(false);
    expect(hasStudentPreviewPreference("admin-two")).toBe(true);
    expect(values.get("other-preference")).toBe("keep");
  });
  it("logout clears every preview marker and preserves unrelated storage", () => {
    rememberStudentPreviewPreference("admin-one");
    rememberStudentPreviewPreference("admin-two");
    values.set("other-preference", "keep");
    clearStudentPreviewPreferences();
    expect([...values.entries()]).toEqual([["other-preference", "keep"]]);
  });
  it("does not interpret arbitrary stored values as preview", () => {
    values.set("dof3a:student-preview:admin-one", "true");
    expect(hasStudentPreviewPreference("admin-one")).toBe(false);
  });
  it("fails closed without blocking explicit preview, exit or logout when storage access throws", () => {
    vi.stubGlobal("window", { get sessionStorage() { throw new Error("Storage blocked"); } });
    expect(hasStudentPreviewPreference("admin-one")).toBe(false);
    expect(() => rememberStudentPreviewPreference("admin-one")).not.toThrow();
    expect(() => clearStudentPreviewPreference("admin-one")).not.toThrow();
    expect(() => clearStudentPreviewPreferences()).not.toThrow();
  });
});
