import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const source = (path: string) => readFileSync(resolve(root, path), "utf8");

describe("V321：刪除後 LINE external identity 重建", () => {
  it("刪除會員時必須同時移除其所有 external identities", () => {
    const db = source("server/db.ts");
    const deletion = db.slice(db.indexOf("export async function deleteUserById"), db.indexOf("export async function getUserByEmail"));
    const anonymization = source("server/services/shipmentAnonymization.ts");
    const cleanup = "await tx.delete(userExternalIdentities).where(eq(userExternalIdentities.userId, userId));";
    const eraseIdentity = "await tx.update(users).set(erased)";

    // 原 assert 1：db.ts 的內聯清理已委派到真匿名化服務；仍以本人
    // userId 刪除所有 provider identities，且與登入身份清除同一交易。
    expect(deletion).toContain('await import("./services/shipmentAnonymization")');
    expect(deletion).toContain("return anonymizeAccountForDeletion(db, userId);");
    expect(anonymization).toContain("await db.transaction(async tx => {");
    expect(anonymization).toContain(cleanup);

    // 原 assert 2：歷史 users.id 現保留為不可登入 tombstone，不再硬刪；
    // 等義且更強地要求 external identities 先清除，再按本人原 openId
    // 做條件式身份抹除，不能重設歷史 owner 或保留 LINE/登入憑證。
    expect(anonymization).toContain(eraseIdentity);
    expect(anonymization.indexOf(cleanup)).toBeLessThan(anonymization.indexOf(eraseIdentity));
    expect(anonymization).toContain(".where(and(eq(users.id, userId), eq(users.openId, before.openId)))");
    expect(anonymization).toContain('openId: `deleted:${randomUUID()}`, isActive: false, loginMethod: "deleted"');
    expect(anonymization).toContain("piggyId: null, email: null, passwordHash: null");
    expect(anonymization).toContain("memberNo: null, referralCode: null, referrerId: null, lineUserId: null");
    expect(anonymization).toContain("lineDisplayName: null, linePictureUrl: null, lineLinkedAt: null");
    expect(anonymization).not.toMatch(/\b(?:db|tx)\.delete\(users\)/);
    expect(deletion).not.toMatch(/\b(?:db|tx)\.delete\(users\)/);
    expect(anonymization).toContain('if (!erasedUser) throw new Error("ACCOUNT_DELETION_IDENTITY_CONFLICT")');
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
