import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

const serverRoot = path.resolve(import.meta.dirname);
const originalStagingMode = process.env.STAGING_MODE;

afterEach(() => {
  if (originalStagingMode === undefined) delete process.env.STAGING_MODE;
  else process.env.STAGING_MODE = originalStagingMode;
  vi.resetModules();
});

describe("V78 staging 外部副作用護欄", () => {
  it("STAGING_MODE=true 時必須拒絕外部副作用", async () => {
    process.env.STAGING_MODE = "true";
    vi.resetModules();
    const staging = await import("./_core/staging");

    expect(staging.isStagingMode).toBe(true);
    expect(staging.isExternalEffectBlocked()).toBe(true);
    expect(() => staging.assertExternalEffectAllowed("測試外部服務")).toThrow("STAGING_MODE 已啟用");
  });

  it("非 staging 環境不會誤封鎖服務", async () => {
    delete process.env.STAGING_MODE;
    vi.resetModules();
    const staging = await import("./_core/staging");

    expect(staging.isStagingMode).toBe(false);
    expect(() => staging.assertExternalEffectAllowed("測試外部服務")).not.toThrow();
  });

  it("LINE、Email、發票與三個金流入口都有集中護欄", () => {
    const requiredGuards = [
      ["linePush.ts", "ENV.isStaging"],
      ["services/email.ts", "isExternalEffectBlocked"],
      ["services/amego.ts", "assertExternalEffectAllowed(\"電子發票 API\")"],
      ["services/ecpay.ts", "assertExternalEffectAllowed(\"綠界付款訂單建立\")"],
      ["services/newebpay.ts", "assertExternalEffectAllowed(\"藍新付款訂單建立\")"],
      ["services/sinopac.ts", "assertExternalEffectAllowed(\"豐收款 API\")"],
    ];

    for (const [file, guard] of requiredGuards) {
      const content = fs.readFileSync(path.join(serverRoot, file), "utf8");
      expect(content, `${file} should have ${guard}`).toContain(guard);
    }
  });

  it("管理端手動逾期提醒必須走集中 LINE 推播服務，不可旁路直接 fetch", () => {
    const shipmentsRouter = fs.readFileSync(
      path.join(serverRoot, "routers/admin/shipments.ts"),
      "utf8",
    );
    const start = shipmentsRouter.indexOf("sendOverdueReminders: adminProcedure");
    const end = shipmentsRouter.indexOf("}),\n});", start);
    const overdueSource = shipmentsRouter.slice(start, end);

    expect(overdueSource).toContain("getUsersByIds(Array.from(new Set(overdue.map");
    expect(overdueSource).toContain('event: "overdue_reminder"');
    expect(overdueSource).toContain("await sendLinePush({");
    expect(overdueSource).not.toContain('fetch("https://api.line.me/v2/bot/message/push"');
    expect(overdueSource).not.toContain("await getUserById(s.userId)");
  });
});
