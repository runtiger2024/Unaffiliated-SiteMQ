import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

const apiRoute = readFileSync("/home/ubuntu/piggy-code-review/server/appApiRoute.ts", "utf8");
const emailSetup = readFileSync("/home/ubuntu/piggy-mobile/app/email-setup.tsx", "utf8");

describe("V322：Email 補件後 App session 連續性", () => {
  it("原生 REST 必須在有 Bearer 時優先以 App JWT 解析會員，不混入 web session SDK", () => {
    const resolver = apiRoute.slice(apiRoute.indexOf("async function resolveUser"), apiRoute.indexOf('appApiRouter.use("/api/v1"'));
    expect(resolver).toContain("if (raw) {");
    expect(resolver).toContain("const claims = await verifyAppAccessToken(raw)");
    expect(resolver).toContain("const user = await getUserByOpenId(claims.openId)");
    expect(resolver.indexOf("if (raw)")).toBeLessThan(resolver.indexOf("sdk.authenticateRequest"));
  });

  it("Email 補件成功後必須先確認會員 REST 資料可讀，才導向首頁", () => {
    const submit = emailSetup.slice(emailSetup.indexOf("const submit"), emailSetup.indexOf("return <PiggyScrollScreen"));
    expect(submit).toContain("await appAuth.updateInvoiceEmail(email)");
    expect(submit).toContain("const updatedProfile = await appData.profile()");
    expect(submit).toContain("if (!updatedProfile.email?.trim())");
    expect(submit.indexOf("await appData.profile()")).toBeLessThan(submit.indexOf('router.replace("/")'));
  });
});
