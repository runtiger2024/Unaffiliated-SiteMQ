import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = "/home/ubuntu";
const read = (file: string) => fs.readFileSync(path.join(root, file), "utf8");

describe("V156 常用 Email 與 OTA 水平進度", () => {
  it("LINE／Apple 會員只需填寫 Email，不再被 Email 驗證阻擋集運", () => {
    const api = read("piggy-code-review/server/appApiRoute.ts");
    const auth = read("piggy-code-review/server/routers/auth.ts");
    expect(api).toContain('"INVOICE_EMAIL_REQUIRED"');
    expect(api).toContain('&& !user.email');
    expect(auth).toContain("updateInvoiceEmail");
    expect(auth).toContain("emailVerified: false");
  });

  it("雙 App OTA 畫面使用小跑豬與水平進度條，不再使用轉圈圈", () => {
    for (const file of ["piggy-mobile/app/_layout.tsx", "piggy-admin-mobile/app/_layout.tsx"]) {
      const layout = read(file);
      expect(layout).toContain("otaTrack");
      expect(layout).toContain("otaFill");
      expect(layout).toContain("otaPercent");
      expect(layout).not.toContain("ActivityIndicator");
    }
  });
});
