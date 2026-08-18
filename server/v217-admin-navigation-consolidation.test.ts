import { describe, expect, it } from "vitest";
import fs from "node:fs";

describe("V217 管理端導覽收斂", () => {
  const shell = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/src/admin/AdminShell.tsx", "utf8");
  const settings = fs.readFileSync("/home/ubuntu/piggy-admin-mobile/app/admin/settings.tsx", "utf8");

  it("底部導覽僅保留六個高頻、中文化營運入口", () => {
    const labels = [...shell.matchAll(/label: "([^"]+)"/g)].map((match) => match[1]);
    expect(labels).toEqual(["總覽", "倉庫", "包裹", "集運", "財務", "設定"]);
    expect(labels).toHaveLength(6);
  });

  it("設定入口彙整低頻營運工具，且維持設定權限群組", () => {
    expect(shell).toContain('href: "/admin/settings"');
    expect(shell).toContain('permissions: ["settings", "news", "faq", "service_items", "line_broadcast", "roles", "logs"]');
    expect(settings).toContain("收款銀行帳戶");
    expect(settings).toContain("倉庫收件資訊");
  });

  it("操作日誌只對有權限的管理員顯示", () => {
    expect(shell).toContain("const canReadLogs = fullAccess || permissions?.includes(\"logs\")");
    expect(shell).toContain("canReadLogs ?");
    expect(shell).toContain('router.push("/admin/activity-logs" as any)');
  });
});
