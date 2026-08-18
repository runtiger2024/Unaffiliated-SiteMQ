import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const read = (path: string) => readFileSync(resolve(process.cwd(), path), "utf8");

describe("V178 production content safety migration 防護", () => {
  it("需明確認可、拒絕 staging 並以 TLS transaction 冪等建立結構", () => {
    const script = read("scripts/ensure-production-content-safety.mjs");
    expect(script).toContain('const confirmation = "YES_I_UNDERSTAND_CONTENT_SAFETY_MIGRATION"');
    expect(script).toContain('process.env.STAGING_MODE === "true"');
    expect(script).toContain("ssl: { rejectUnauthorized: false }");
    expect(script).toContain('await client.query("BEGIN")');
    expect(script).toContain('await client.query("COMMIT")');
    expect(script).toContain('await client.query("ROLLBACK")');
    expect(script).toContain('CREATE TABLE IF NOT EXISTS "user_blocks"');
    expect(script).toContain('CREATE TABLE IF NOT EXISTS "content_reports"');
    expect(script).toContain('ADD COLUMN IF NOT EXISTS "isHidden"');
  });

  it("package script 指向唯一受控 migration，不使用破壞性 drop 或 truncate", () => {
    const pkg = read("package.json");
    const script = read("scripts/ensure-production-content-safety.mjs");
    expect(pkg).toContain('"db:ensure:production-content-safety": "node scripts/ensure-production-content-safety.mjs"');
    expect(script).not.toMatch(/\bDROP\b|\bTRUNCATE\b/);
  });
});
