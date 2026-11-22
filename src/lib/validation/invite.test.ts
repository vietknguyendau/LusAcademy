import { describe, expect, it } from "vitest";
import { inviteSchema } from "./invite";

const base = {
  fullName: "Alex Nguyen",
  phone: "",
  role: "employee" as const,
  locale: "vi" as const,
  locationIds: ["2b0b8a8e-3c55-4d0e-9a52-8f1f7a1d2c11"],
  jobRoleIds: [],
};

describe("inviteSchema", () => {
  it("accepts a minimal employee invite", () => {
    expect(inviteSchema.safeParse(base).success).toBe(true);
  });
  it("requires a location unless inviting an owner", () => {
    expect(inviteSchema.safeParse({ ...base, locationIds: [] }).success).toBe(false);
    expect(inviteSchema.safeParse({ ...base, role: "owner", locationIds: [] }).success).toBe(true);
  });
  it("validates optional phone numbers", () => {
    expect(inviteSchema.safeParse({ ...base, phone: "612-555-0123" }).success).toBe(true);
    expect(inviteSchema.safeParse({ ...base, phone: "123" }).success).toBe(false);
  });
  it("rejects unknown languages and blank names", () => {
    expect(inviteSchema.safeParse({ ...base, locale: "fr" }).success).toBe(false);
    expect(inviteSchema.safeParse({ ...base, fullName: "   " }).success).toBe(false);
  });
});
