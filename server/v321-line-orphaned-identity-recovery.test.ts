import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("V321：刪除後 LINE external identity 重建", () => {
  it("刪除會員時必須同時移除其所有 external identities", () => {
    const db = source("server/db.ts");
    const deletion = db.slice(db.indexOf("export async function deleteUserById"), db.indexOf("export async function getUserByEmail"));
    expect(deletion).toContain("await db.delete(userExternalIdentities).where(eq(userExternalIdentities.userId, userId));");
    expect(deletion.indexOf("userExternalIdentities")).toBeLessThan(deletion.indexOf("await db.delete(users)"));
  });

  it("僅可回收沒有 live users owner 的孤立 provider subject，不能覆寫現有會員綁定", () => {
    const db = source("server/db.ts");
    const identity = db.slice(db.indexOf("export async function createUserExternalIdentity"), db.indexOf("export async function touchUserExternalIdentity"));
    expect(identity).toContain(".leftJoin(users, eq(userExternalIdentities.userId, users.id))");
    expect(identity).toContain("existingIdentity.ownerId === null");
    expect(identity).toContain("await db.delete(userExternalIdentities)");
    expect(identity).toContain('if (!owner || owner.id !== input.userId) throw new Error("外部登入身分已綁定至其他會員")');
  });

  it("LINE callback 必須保留不含個資的 user_resolution error code，供 App 顯示可重試結果", () => {
    const callback = source("server/lineCallback.ts");
    expect(callback).toContain('stage: typeof stage === "string" ? stage : "unknown"');
    expect(callback).toContain("errorCode,");
    expect(callback).toContain("error=${errorCode}");
    expect(callback).toContain("let appRedirectUri = \"com.runpiggy.client://auth/complete\"");
    expect(callback).toContain("if (appState?.redirectUri) appRedirectUri = appState.redirectUri");
    expect(callback).toContain("${appRedirectUri}?provider=line&error=${errorCode}");
  });
});
