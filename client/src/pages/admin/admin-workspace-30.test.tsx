import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { LineSettingsContent } from "@/pages/admin/AdminLineSettings";
import { LineDiagnosticsPanel, lineDiagnosticEventLabel } from "@/pages/admin/v402WA/LineDiagnosticsPanel";
import { LineNotificationWork, LineSettingsWork, isLineReminderDays, canSendLineTest } from "@/components/admin/workspace-30-notifications";
import { lineSettingsTabFromHash } from "@/lib/adminLineSettingsTab";
import { createContentSettingSaveController } from "@/lib/contentSettingSave";
import { resetWebSession } from "@/lib/v402W0/session";
import { LINE_NOTIFICATION_EVENTS, lineNotificationGroups, readLinePushSettings, toggleCurrentLineEvents } from "@shared/lineNotificationEvents";

const api = vi.hoisted(() => ({ read: vi.fn(), save: vi.fn(), send: vi.fn(), logs: vi.fn(), outbox: vi.fn(), waRead: vi.fn() }));
vi.mock("@/lib/trpc", () => ({ trpc: {
  useUtils: () => ({ client: { admin: { settings: { get: { query: api.read } } } }, admin: { linePushLogs: { list: { fetch: api.logs }, outbox: { fetch: api.outbox } } } }),
  admin: {
    settings: { get: { useQuery: api.read }, upsert: { useMutation: () => ({ mutateAsync: api.save, isPending: false }) } },
    lineBroadcast: { sendTest: { useMutation: () => ({ mutate: api.send, isPending: false }) } },
  },
} }));
vi.mock("@/pages/admin/v402WA/core", () => ({ useWASession: () => ({ accountId: 7, epoch: 1 }), useWACurrent: () => () => true, useWARead: api.waRead, reliableTime: () => "台灣時間" }));
vi.mock("@/pages/admin/v402WA/PageScope", () => ({ WAPageScope: ({ children }: any) => children }));
vi.mock("@/components/AdminDashboardLayout", () => ({ default: ({ children }: any) => children }));
vi.mock("@/components/RecoverableSection", () => ({ RecoverableSection: ({ children }: any) => children }));
vi.mock("@/components/UiText", () => ({ UiText: ({ fallback }: { fallback: string }) => fallback }));

beforeEach(async () => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  await resetWebSession(7);
  api.read.mockReturnValue({ data: { value: {} }, isLoading: false, isError: false, isFetching: false });
  api.waRead.mockReturnValue({ hasConfirmedData: false, pending: false, value: undefined, failureKind: null, reload: vi.fn() });
});

function panelTags(markup: string) { return markup.match(/<section[^>]*data-admin-work-panel="[^"]+"/g) ?? []; }

describe("第30單元：五工作與草稿掛載", () => {
  it.each(["settings", "push", "scheduler", "logs", "broadcast"])("%s 保留歷史 hash 與 true React 同一份工作內容", active => {
    expect(lineSettingsTabFromHash(`#${active}`)).toBe(active);
    const onSelect = vi.fn(), writer = vi.fn();
    const markup = renderToStaticMarkup(<LineSettingsWork active={active} onSelect={onSelect} settings={<input defaultValue="連線草稿" />} push={<button onClick={writer}>通知設定</button>} scheduler={<input defaultValue="30" />} logs={<p>原紀錄</p>} broadcast={<a href="/admin/line-broadcast">唯一群發</a>} />);
    const panels = panelTags(markup);
    expect(panels).toHaveLength(5);
    for (const id of ["settings", "push", "scheduler", "logs", "broadcast"]) {
      const tag = panels.find(value => value.includes(`data-admin-work-panel="${id}"`))!;
      expect(tag.includes("hidden")).toBe(id !== active);
      expect(tag.includes("inert")).toBe(id !== active);
    }
    expect(markup).toContain('value="連線草稿"');
    expect(markup).toContain('value="30"');
    expect(markup).toContain('/admin/line-broadcast');
    expect(onSelect).not.toHaveBeenCalled();
    expect(writer).not.toHaveBeenCalled();
  });
  it("無效或任意 fragment 保留 settings 預設，不新增流程", () => {
    for (const hash of ["", "#send", "#settings/other", "#PUSH", "#refund"]) expect(lineSettingsTabFromHash(hash)).toBe("settings");
  });
  it.each(["settings", "push", "scheduler", "logs", "broadcast"])("實際頁面 #%s 只讀設定，不保存或發 LINE", active => {
    vi.stubGlobal("window", { location: { hash: `#${active}`, origin: "https://example.test" } });
    const markup = renderToStaticMarkup(<LineSettingsContent />);
    expect(markup).toContain("LINE 設定");
    const topPanels = panelTags(markup).filter(tag => ["settings", "push", "scheduler", "logs", "broadcast"].some(id => tag.includes(`data-admin-work-panel="${id}"`)));
    expect(topPanels.find(tag => tag.includes(`data-admin-work-panel="${active}"`))).not.toContain("hidden");
    expect(markup).toContain("台灣時間 09:00");
    expect(markup).toContain("1–30 天");
    expect(markup).toContain("儲存範圍");
    expect(api.save).not.toHaveBeenCalled();
    expect(api.send).not.toHaveBeenCalled();
    expect(api.logs).not.toHaveBeenCalled();
    expect(api.outbox).not.toHaveBeenCalled();
    expect(api.waRead.mock.calls[0][2]).toBe(active === "logs");
    expect(api.waRead.mock.calls[1][2]).toBe(false);
  });
});

describe("第30單元：對象、分類、單項通知", () => {
  it("真 React 對象／分类／事件沿原事件鍵，只有每層選中內容可見、可操作", () => {
    const onToggle = vi.fn(), onToggleGroup = vi.fn();
    const markup = renderToStaticMarkup(<LineNotificationWork settings={toggleCurrentLineEvents({ legacy_notification: false }, true)} onToggle={onToggle} onToggleGroup={onToggleGroup} />);
    const tags = panelTags(markup);
    const admin = tags.find(tag => tag.includes('data-admin-work-panel="admin"'))!;
    expect(admin).toContain("hidden"); expect(admin).toContain("inert");
    for (const group of [...lineNotificationGroups(false), ...lineNotificationGroups(true)]) {
      group.events.forEach((event, index) => {
        const tag = tags.find(value => value.includes(`data-admin-work-panel="${event.key}"`))!;
        expect(tag.includes("hidden")).toBe(index !== 0);
        expect(tag.includes("inert")).toBe(index !== 0);
        expect(markup).toContain(event.label);
      });
    }
    expect(markup).not.toContain('data-admin-work-panel="legacy_notification"');
    expect(markup).toContain("尚未儲存的變更不會生效");
    expect(onToggle).not.toHaveBeenCalled(); expect(onToggleGroup).not.toHaveBeenCalled();
  });
  it("資料讀取與批改只涵蓋現行事件，歷史鍵保持原值", () => {
    const loaded = readLinePushSettings({ legacy_notification: false });
    const disabled = toggleCurrentLineEvents(loaded, false);
    expect(disabled.legacy_notification).toBe(false);
    expect(LINE_NOTIFICATION_EVENTS.every(event => disabled[event.key] === false)).toBe(true);
    expect(() => readLinePushSettings({ broken: "true" })).toThrow();
  });
  it("提醒門檻仍為1–30天整數，不接受空白、科學記號、負值或超出範圍", () => {
    for (let i = 1; i <= 30; i++) expect(isLineReminderDays(String(i))).toBe(true);
    for (const value of ["", "0", "31", "1.5", "-1", " 3", "03", "3e0"]) expect(isLineReminderDays(value)).toBe(false);
  });
});

describe("第30單元：分開查原紀錄，不推定送達，不重送", () => {
  it("事件使用共同名稱，未知历史碼維持原碼", () => {
    expect(lineDiagnosticEventLabel("overdue_reminder")).toBe("逾期付款提醒（overdue_reminder）");
    expect(lineDiagnosticEventLabel("legacy_event")).toBe("legacy_event");
  });
  it("真 React 診斷各自條件及單頁50筆，只開發送讀取，排程保持 hidden/inert", () => {
    api.waRead.mockImplementation((key: string) => ({ hasConfirmedData: true, pending: false, failureKind: null, reload: vi.fn(), value: { total: 1, data: key.startsWith("line-logs") ? [{ id: 1, event: "overdue_reminder", userId: 7, status: "sent", reasonText: "原原因", nextAction: "查原紀錄" }] : [{ id: 2, event: "legacy_event", notificationId: "N2", userId: 7, status: "UNKNOWN", attempts: 1, reasonText: "原原因", nextAction: "查原紀錄" }] } }));
    const markup = renderToStaticMarkup(<LineDiagnosticsPanel />);
    expect(markup).toContain("逾期付款提醒（overdue_reminder）");
    expect(markup).toContain("legacy_event");
    expect(markup).toContain("排程狀態待確認");
    expect(markup).toContain("不提供人工重送");
    expect(markup).toContain("未確認送達／已讀");
    const tags = panelTags(markup);
    expect(tags.find(tag => tag.includes('data-admin-work-panel="outbox"'))).toContain("hidden");
    expect(tags.find(tag => tag.includes('data-admin-work-panel="outbox"'))).toContain("inert");
    expect(api.waRead.mock.calls[0][2]).toBe(true);
    expect(api.waRead.mock.calls[1][2]).toBe(false);
    api.waRead.mock.calls[0][1](); api.waRead.mock.calls[1][1]();
    expect(api.logs).toHaveBeenCalledWith({ page: 1, limit: 50, status: undefined, event: undefined });
    expect(api.outbox).toHaveBeenCalledWith({ page: 1, limit: 50, status: undefined, event: undefined });
    expect(api.send).not.toHaveBeenCalled(); expect(api.save).not.toHaveBeenCalled();
  });
  it("離開診斷工作時兩讀取均停用，不以查無推定未送出", () => {
    const markup = renderToStaticMarkup(<LineDiagnosticsPanel enabled={false} />);
    expect(api.waRead.mock.calls.every(call => call[2] === false)).toBe(true);
    expect(markup).toContain("查無不代表未送出");
  });
  it("測試訊息UNKNOWN、送出中、讀取未確認與保存鎖均禁止再次送出", () => {
    const ready = { ready: true, saveState: "idle", pending: false, result: "idle", userId: " U123 " };
    expect(canSendLineTest(ready)).toBe(true);
    for (const change of [{ result: "unknown" }, { result: "sending" }, { pending: true }, { ready: false }, { saveState: "unknown" }, { saveState: "saving" }, { userId: " " }]) expect(canSendLineTest({ ...ready, ...change })).toBe(false);
  });
});

describe("第30單元：原保存與session安全鎖", () => {
  it("原保存未回覆即UNKNOWN，另一工作也不能重送，只讀原key核對", async () => {
    const controller = createContentSettingSaveController();
    const writer = vi.fn().mockRejectedValue(Error("lost acknowledgement"));
    expect(await controller.save(true, { line_push_settings: { package_received: true, legacy_event: false } }, writer)).toBe("unknown");
    expect(controller.state).toBe("unknown");
    expect(await controller.save(true, { overdue_reminder_days: "30" }, writer)).toBe("ignored");
    expect(writer).toHaveBeenCalledTimes(1);
    const read = vi.fn().mockResolvedValue({ package_received: false, legacy_event: false });
    expect(await controller.confirm(read)).toBe(false);
    expect(controller.state).toBe("unknown");
    read.mockResolvedValue({ package_received: true, legacy_event: false });
    expect(await controller.confirm(read)).toBe(true);
    expect(read).toHaveBeenCalledWith("line_push_settings");
    expect(controller.state).toBe("idle");
    expect(writer).toHaveBeenCalledTimes(1);
  });
  it("排程仍依原兩key與字串value順序保存，不與通知或連線合併", async () => {
    const controller = createContentSettingSaveController();
    const writer = vi.fn().mockResolvedValue({ success: true });
    expect(await controller.save(true, { overdue_reminder_auto: "true", overdue_reminder_days: "30" }, writer)).toBe("saved");
    expect(writer.mock.calls).toEqual([["overdue_reminder_auto", "true"], ["overdue_reminder_days", "30"]]);
  });
  it("身份切換或讀取未確認不允許保存，不解除舊session鎖", async () => {
    const controller = createContentSettingSaveController();
    const writer = vi.fn();
    expect(await controller.save(false, { line_channel_id: "synthetic" }, writer)).toBe("ignored");
    await resetWebSession(8);
    expect(await controller.save(true, { line_channel_id: "synthetic" }, writer)).toBe("ignored");
    expect(writer).not.toHaveBeenCalled();
  });
});
