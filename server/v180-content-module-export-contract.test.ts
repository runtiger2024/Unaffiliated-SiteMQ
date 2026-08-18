import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const read = (relative: string) => fs.readFileSync(path.join(root, relative), "utf8");

describe("V180 內容安全資料層匯出契約", () => {
  it("筆記 router 明確引用內容安全子模組，避免解析到同名舊相容檔", () => {
    const router = read("server/routers/notes.ts");
    const barrel = read("server/db/index.ts");
    const content = read("server/db/content.ts");

    expect(router).toContain('from "../db/content"');
    expect(barrel).toContain('export * from "./content"');
    expect(content).toContain("export async function blockUser");
    expect(content).toContain("export async function createContentReport");
  });
});
