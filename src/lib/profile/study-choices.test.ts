import { describe, expect, it } from "vitest";
import { validateStudyChoices } from "./study-choices";
describe("one-time study track", () => {
  const current = { academic_path: "sciences", selected_subjects: ["physics"] };
  it("allows either track on first setup", () => {
    expect(validateStudyChoices({ ...current, selected_subjects: [] }, "arts", ["history", "arabic"])).toBeNull();
  });
  it("allows adding common and same-track subjects", () => {
    expect(validateStudyChoices(current, "sciences", ["physics", "chemistry", "arabic"])).toBeNull();
  });
  it("rejects switching tracks, removing subjects, or adding cross-track subjects", () => {
    expect(validateStudyChoices(current, "arts", ["physics", "history"])).not.toBeNull();
    expect(validateStudyChoices(current, "sciences", ["chemistry"])).not.toBeNull();
    expect(validateStudyChoices(current, "sciences", ["physics", "history"])).not.toBeNull();
  });
});
