import { describe, expect, it } from "vitest";

describe("Cloudinary staging 憑證", () => {
  it("可透過唯讀資源清單端點完成驗證，且不寫入或刪除媒體", async () => {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const apiSecret = process.env.CLOUDINARY_API_SECRET;
    expect(cloudName).toBeTruthy();
    expect(apiKey).toBeTruthy();
    expect(apiSecret).toBeTruthy();

    const authorization = Buffer.from(`${apiKey}:${apiSecret}`).toString("base64");
    const response = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName!)}/resources/image?max_results=1`, {
      headers: { Authorization: `Basic ${authorization}` },
    });
    expect(response.status).toBe(200);
    const payload = await response.json() as { resources?: unknown[] };
    expect(Array.isArray(payload.resources)).toBe(true);
  }, 20_000);
});
