import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const mobileRoot = "/home/ubuntu/piggy-mobile";

describe("V137 客戶端通知已讀操作", () => {
  const apiClient = readFileSync(resolve(mobileRoot, "src/api/client.ts"), "utf8");
  const screen = readFileSync(resolve(mobileRoot, "app/notifications.tsx"), "utf8");

  it("只透過既有受驗證 notifications 程序標示已讀", () => {
    expect(apiClient).toContain('trpcAuthed<{ success: true }>("notifications.markRead", { id }, "POST")');
    expect(apiClient).toContain('trpcAuthed<{ success: true }>("notifications.markAllRead", null, "POST")');
  });

  it("通知中心提供逐筆與全部已讀，且不將已讀通知重複寫入", () => {
    expect(screen).toContain("const markRead = useCallback");
    expect(screen).toContain("if (!current || current.isRead) return;");
    expect(screen).toContain('label="全部標示為已讀"');
    expect(screen).toContain("onPress={() => markRead(item.id)}");
  });
});
