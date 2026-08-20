import { describe, expect, it } from "vitest";
import fs from "node:fs";

const adminApi = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/adminApi.ts", "utf8");
const eas = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/eas.json", "utf8");

describe("V329 管理端 production-internal 環境防錯", () => {
  it("未帶 OTA 環境變數時會安全回落正式 API，而非 staging", () => {
    expect(adminApi).toContain('?? "https://runpiggy-api.onrender.com"');
    expect(adminApi).not.toContain('?? "https://runpiggy-staging.onrender.com"');
    expect(adminApi).toContain('process.env.EXPO_PUBLIC_STAGING_MODE === "true"');
  });

  it("production-internal profile 明確採用正式 API 與 staging=false", () => {
    const profile = eas.slice(eas.indexOf('"productionInternal"'), eas.indexOf('"submit"'));
    expect(profile).toContain('"channel": "production-internal"');
    expect(profile).toContain('"EXPO_PUBLIC_API_BASE_URL": "https://runpiggy-api.onrender.com"');
    expect(profile).toContain('"EXPO_PUBLIC_STAGING_MODE": "false"');
  });
});
