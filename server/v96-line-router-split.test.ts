import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { resolve } from "path";

const lineRouterSource = readFileSync(resolve(__dirname, "../server/routers/admin/line.ts"), "utf-8");
const adminIndexSource = readFileSync(resolve(__dirname, "../server/routers/admin/index.ts"), "utf-8");

describe("V96：LINE 管理 router 分域與 staging 推播護欄", () => {
  it("由獨立 line router 維持既有廣播程序契約", () => {
    for (const procedure of ["list:", "getById:", "create:", "update:", "delete:", "send:", "linkedUsers:", "sendTest:"]) {
      expect(lineRouterSource).toContain(procedure);
    }
    expect(adminIndexSource).toContain('import { lineBroadcastRouter } from "./line"');
    expect(adminIndexSource).toContain("lineBroadcast: lineBroadcastRouter");
  });

  it("廣播在執行直接 LINE API 呼叫前強制經過 staging 外部副作用護欄", () => {
    expect(lineRouterSource).toContain('assertExternalEffectAllowed("LINE 廣播推播")');
    expect(lineRouterSource.indexOf('assertExternalEffectAllowed("LINE 廣播推播")')).toBeLessThan(
      lineRouterSource.indexOf('fetch("https://api.line.me/v2/bot/message/push"')
    );
  });

  it("保留廣播活動日誌與逐筆發送記錄", () => {
    expect(lineRouterSource).toContain('action: "CREATE_LINE_BROADCAST"');
    expect(lineRouterSource).toContain('action: "UPDATE_LINE_BROADCAST"');
    expect(lineRouterSource).toContain('action: "DELETE_LINE_BROADCAST"');
    expect(lineRouterSource).toContain('action: "SEND_LINE_BROADCAST"');
    expect(lineRouterSource).toContain("writePushLog");
  });
});
