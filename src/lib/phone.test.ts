import { describe, expect, it } from "vitest";
import { formatPhone, maskPhone, toE164 } from "./phone";

describe("toE164", () => {
  it("accepts common US formats", () => {
    expect(toE164("612-555-0123")).toBe("+16125550123");
    expect(toE164("(612) 555 0123")).toBe("+16125550123");
    expect(toE164("+1 612 555 0123")).toBe("+16125550123");
    expect(toE164("1-612-555-0123")).toBe("+16125550123");
  });

  it("accepts international numbers written with +", () => {
    expect(toE164("+52 55 1234 5678")).toBe("+525512345678");
  });

  it("rejects junk", () => {
    expect(toE164("")).toBeNull();
    expect(toE164("12345")).toBeNull();
    expect(toE164("not a phone")).toBeNull();
  });
});

describe("display helpers", () => {
  it("formats and masks", () => {
    expect(formatPhone("+16125550123")).toBe("(612) 555-0123");
    expect(maskPhone("+16125550123")).toBe("••• ••• ••23");
  });
});
