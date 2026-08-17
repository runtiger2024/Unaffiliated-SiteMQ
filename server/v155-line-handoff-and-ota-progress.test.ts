import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const read = (path: string) => readFileSync(path, "utf8");

describe("V155：LINE HTTPS handoff 與 OTA 小跑豬進度", () => {
  it("原生 LINE flow 對 token endpoint 使用受信任 HTTPS callback，成功 deep link 只含單次 code", () => {
    const source = read("/home/ubuntu/piggy-code-review/server/lineCallback.ts");
    expect(source).toContain('origin = isStagingMode\n        ? "https://runpiggy-staging.onrender.com"\n        : "https://runpiggy-api.onrender.com"');
    expect(source).toContain("return res.redirect(`${handoff.redirectUri}?provider=line&code=${encodeURIComponent(handoff.code)}`)");
    expect(source).not.toContain("?provider=line&token=");
  });

  it("雙 App OTA 期間顯示保持比例的豬頭進度畫面並在失敗時回到可用版本", () => {
    for (const path of ["/home/ubuntu/piggy-mobile/app/_layout.tsx", "/home/ubuntu/piggy-admin-mobile/app/_layout.tsx"]) {
      const source = read(path);
      expect(source).toContain("function OtaProgress");
      expect(source).toContain("piggy-original-logo.png");
      expect(source).toContain('resizeMode="contain"');
      expect(source).toContain('setOtaStage("downloading")');
      expect(source).toContain("setOtaStage(null)");
    }
  });
});
