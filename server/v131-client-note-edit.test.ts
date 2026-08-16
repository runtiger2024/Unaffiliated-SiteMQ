import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const read = (relativePath: string) => fs.readFileSync(path.join(root, relativePath), "utf8");

describe("V131：客戶端本人筆記編輯", () => {
  it("應封裝正式 notes.update 所有權程序", () => {
    expect(read("../piggy-mobile/src/api/client.ts")).toContain('"notes.update"');
  });

  it("應只對本人筆記顯示全螢幕編輯入口", () => {
    const page = read("../piggy-mobile/app/notes.tsx");
    expect(page).toContain("selected.userId === currentUserId");
    expect(page).toContain("編輯我的筆記");
    expect(page).toContain("appData.updateNote");
  });
});
