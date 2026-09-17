import { describe, it, expect } from "vitest";
import { canAccess, adminArea, type AdminArea } from "../permissions";
const areas: AdminArea[] = [
  "overview",
  "payments",
  "students",
  "audit",
  "account",
];
describe("administration permission boundaries", () => {
  it.each(areas)("denies student access to %s", (area) =>
    expect(canAccess(null, area)).toBe(false),
  );
  it.each(areas)("allows owner access to %s", (area) =>
    expect(canAccess("owner", area)).toBe(true),
  );
  it("limits payment staff to their work", () => {
    expect(areas.filter((a) => canAccess("payments", a))).toEqual([
      "overview",
      "payments",
      "students",
      "account",
    ]);
  });
  it("classifies plans and bank settings as payment permissions", () => {
    expect(adminArea("/admin/plans")).toBe("payments");
    expect(adminArea("/admin/banks")).toBe("payments");
  });
});
