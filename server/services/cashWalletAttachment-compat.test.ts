import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ENV } from "../_core/env";
import { putCashAttachment, verifyCashAttachment } from "./cashWalletAttachment";

const originalSecret = ENV.cookieSecret;
afterEach(() => { ENV.cookieSecret = originalSecret; });
const input = {
  sourceId: 10,
  sourceToken: "a".repeat(64),
  fileName: "合成憑證.png",
  mimeType: "image/png" as const,
  base64: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0, 1, 2, 3]).toString("base64"),
};
describe("cash attachment existing signing authority compatibility", () => {
  it("supports the existing nonempty secret without changing actor/source/content HMAC binding", async () => {
    ENV.cookieSecret = "synthetic-legacy-secret";
    const put = vi.fn(async (key: string) => ({ key }));
    const saved = await putCashAttachment(input, 2, { put, read: vi.fn() });
    const attachment = verifyCashAttachment(saved.attachmentToken, 2, 10);
    expect(attachment).toMatchObject({ actorId: 2, sourceId: 10, byteLength: 12, mimeType: "image/png" });
    expect(attachment.sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(put).toHaveBeenCalledTimes(1);
    expect(() => verifyCashAttachment(saved.attachmentToken, 3, 10)).toThrow("轉帳憑證無效");
    expect(() => verifyCashAttachment(saved.attachmentToken, 2, 11)).toThrow("轉帳憑證無效");
    const [payload, signature] = saved.attachmentToken.split(".");
    expect(signature).toBe(createHmac("sha256", ENV.cookieSecret).update(`cash-overpayment-attachment-v1:${payload}`).digest("hex"));
    const otherDomain = createHmac("sha256", ENV.cookieSecret).update(payload).digest("hex");
    expect(() => verifyCashAttachment(`${payload}.${otherDomain}`, 2, 10)).toThrow("轉帳憑證無效");
    for (const extra of [{ sha256: "0".repeat(64) }, { byteLength: 13 }, { mimeType: "application/pdf" }]) {
      const changed = Buffer.from(JSON.stringify({ ...attachment, ...extra })).toString("base64url");
      expect(() => verifyCashAttachment(`${changed}.${signature}`, 2, 10)).toThrow("轉帳憑證無效");
    }
  });
  it("rejects an absent signing secret before storage writes", async () => {
    ENV.cookieSecret = "";
    const put = vi.fn(async (key: string) => ({ key }));
    await expect(putCashAttachment(input, 2, { put, read: vi.fn() })).rejects.toThrow("安全附件服務尚未完成設定");
    expect(put).not.toHaveBeenCalled();
  });
});
