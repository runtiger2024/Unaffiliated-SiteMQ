import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const clientEas = JSON.parse(readFileSync("/home/ubuntu/piggy-mobile/eas.json", "utf8"));
const adminEas = JSON.parse(readFileSync("/home/ubuntu/piggy-admin-mobile/eas.json", "utf8"));

describe("V148 正式 API 內部測試發行設定", () => {
  for (const [name, config] of [["客戶端", clientEas], ["管理端", adminEas]] as const) {
    it(`${name} productionInternal 僅供內部測試並指向正式 API`, () => {
      const profile = config.build.productionInternal;
      expect(profile.distribution).toBe("internal");
      expect(profile.channel).toBe("production-internal");
      expect(profile.env.EXPO_PUBLIC_API_BASE_URL).toBe("https://runpiggy-api.onrender.com");
      expect(profile.env.EXPO_PUBLIC_STAGING_MODE).toBe("false");
    });
  }
});
