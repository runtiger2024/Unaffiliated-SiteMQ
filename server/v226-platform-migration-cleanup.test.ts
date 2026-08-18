import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V226 平台遷移替代實作", () => {
  const sdk = fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/sdk.ts", "utf8");
  const context = fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/context.ts", "utf8");
  const oauth = fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/oauth.ts", "utf8");
  const appJwt = fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/appJwt.ts", "utf8");
  const storage = fs.readFileSync("/home/ubuntu/piggy-code-review/server/storage.ts", "utf8");
  const upload = fs.readFileSync("/home/ubuntu/piggy-code-review/server/uploadRoute.ts", "utf8");
  const clientConst = fs.readFileSync("/home/ubuntu/piggy-code-review/client/src/const.ts", "utf8");
  const packageJson = fs.readFileSync("/home/ubuntu/piggy-code-review/package.json", "utf8");

  it("網站 session 與 App Bearer 使用 jose 自建 JWT，而非 Manus OAuth", () => {
    expect(sdk).toContain("Replaces the Manus OAuth SDK with a standalone jose-based implementation");
    expect(sdk).toContain('import { SignJWT, jwtVerify } from "jose"');
    expect(context).toContain("verifyAppAccessToken(bearer)");
    expect(appJwt).toContain("SignJWT");
    expect(oauth).toContain("Manus OAuth has been removed");
  });

  it("檔案儲存以 Cloudinary 實作，且不保留 AWS S3 相依", () => {
    expect(storage).toContain('import { v2 as cloudinary } from "cloudinary"');
    expect(storage).toContain("cloudinary.uploader.upload");
    expect(upload).toContain("Cloudinary via storagePut");
    expect(packageJson).toContain('"cloudinary"');
    expect(packageJson).not.toContain("@aws-sdk/client-s3");
    expect(packageJson).not.toContain("@aws-sdk/s3-request-presigner");
  });

  it("登入導向為本地登入對話框，並保留目前核心使用的 Forge 環境支援", () => {
    expect(clientConst).toContain('return `/?${params.toString()}`');
    expect(clientConst).not.toContain("OAUTH_PORTAL_URL");
    expect(fs.existsSync("/home/ubuntu/piggy-code-review/client/src/components/ManusDialog.tsx")).toBe(false);
    expect(fs.readFileSync("/home/ubuntu/piggy-code-review/server/_core/env.ts", "utf8")).toContain("forgeApiKey");
  });
});
