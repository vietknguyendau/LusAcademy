import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../..");

describe(".env.example", () => {
  const lines = readFileSync(path.join(root, ".env.example"), "utf8")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"));

  it("lists exactly the four variables", () => {
    expect(lines.map((l) => l.split("=")[0]).sort()).toEqual([
      "NEXT_PUBLIC_SITE_URL",
      "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
      "NEXT_PUBLIC_SUPABASE_URL",
      "SUPABASE_SECRET_KEY",
    ]);
  });

  it("has no values", () => {
    for (const l of lines) expect(l.slice(l.indexOf("=") + 1)).toBe("");
  });
});

describe("SETUP.md", () => {
  it("mentions every migration file", () => {
    const setup = readFileSync(path.join(root, "SETUP.md"), "utf8");
    for (const f of readdirSync(path.join(root, "supabase/migrations"))) {
      const short = f.replace(/^\d{10}(\d{4}_.*)\.sql$/, "$1");
      expect(setup, f).toContain(short);
    }
  });
});
