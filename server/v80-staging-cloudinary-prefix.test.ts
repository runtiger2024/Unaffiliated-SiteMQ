import { afterEach, describe, expect, it, vi } from "vitest";

const originalStagingMode = process.env.STAGING_MODE;

afterEach(() => {
  if (originalStagingMode === undefined) delete process.env.STAGING_MODE;
  else process.env.STAGING_MODE = originalStagingMode;
  vi.resetModules();
});

describe("V80 staging Cloudinary 路徑隔離", () => {
  it("在 STAGING_MODE=true 時為上傳鍵加入 staging/ 前綴並移除副檔名", async () => {
    process.env.STAGING_MODE = "true";
    vi.resetModules();
    const { toCloudinaryPublicId } = await import("./storage");

    expect(toCloudinaryPublicId("77933-proofs/payment.png")).toBe(
      "staging/77933-proofs/payment"
    );
  });

  it("staging 已有 staging/ 前綴的鍵不可重複加上前綴", async () => {
    process.env.STAGING_MODE = "true";
    vi.resetModules();
    const { toCloudinaryPublicId } = await import("./storage");

    expect(toCloudinaryPublicId("/staging/77933-proofs/payment.jpeg")).toBe(
      "staging/77933-proofs/payment"
    );
  });

  it("非 staging 環境維持既有 public ID 行為", async () => {
    delete process.env.STAGING_MODE;
    vi.resetModules();
    const { toCloudinaryPublicId } = await import("./storage");

    expect(toCloudinaryPublicId("/77933-proofs/payment.webp")).toBe(
      "77933-proofs/payment"
    );
  });
});
