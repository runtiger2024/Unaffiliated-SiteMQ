import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import type { MallOrder } from "../drizzle/schema";

const mocks = vi.hoisted(() => {
  // Fail closed before any product dependency is imported. Never inspect values.
  delete process.env.DATABASE_URL;
  delete process.env.V394_TEST_DATABASE_URL;
  for (const key of Object.keys(process.env)) {
    if (/^PG/i.test(key) || /(?:DATABASE|POSTGRES|POSTGRESQL|DB_CONNECTION).*URL/i.test(key)) {
      delete process.env[key];
    }
  }
  const forbiddenFetch = vi.fn(() => { throw new Error("V394_OUTBOX_EXTERNAL_HTTP_FORBIDDEN"); });
  globalThis.fetch = forbiddenFetch;
  const unconfigured = (..._: any[]): any => { throw new Error("V394_OUTBOX_UNCONFIGURED_MOCK"); };
  return {
    forbiddenFetch,
    getDb: vi.fn(unconfigured),
    withTransaction: vi.fn(unconfigured),
    getUserById: vi.fn(unconfigured),
    getSettingByKey: vi.fn(unconfigured),
    getLinePushTemplateByEvent: vi.fn(unconfigured),
    claimNextNotificationOutbox: vi.fn(unconfigured),
    recoverExpiredNotificationOutboxLeases: vi.fn(unconfigured),
    markNotificationOutboxSent: vi.fn(unconfigured),
    markNotificationOutboxRetry: vi.fn(unconfigured),
    markNotificationOutboxSkipped: vi.fn(unconfigured),
    provider: vi.fn(unconfigured),
  };
});

// Complete .ts absolute paths are intentional: no importOriginal/DB fallback.
vi.mock("/home/ubuntu/piggy-code-review/server/db.ts", () => ({
  getDb: mocks.getDb,
  withTransaction: mocks.withTransaction,
  getUserById: mocks.getUserById,
  getSettingByKey: mocks.getSettingByKey,
  getLinePushTemplateByEvent: mocks.getLinePushTemplateByEvent,
  claimNextNotificationOutbox: mocks.claimNextNotificationOutbox,
  recoverExpiredNotificationOutboxLeases: mocks.recoverExpiredNotificationOutboxLeases,
  markNotificationOutboxSent: mocks.markNotificationOutboxSent,
  markNotificationOutboxRetry: mocks.markNotificationOutboxRetry,
  markNotificationOutboxSkipped: mocks.markNotificationOutboxSkipped,
}));
// If the absolute db mock ever fails to match, importing its driver fails rather
// than running getDb's nullable fallback or touching a pool.
vi.mock("pg", () => { throw new Error("V394_OUTBOX_REAL_DB_IMPORT_FORBIDDEN"); });
vi.mock("drizzle-orm/node-postgres", () => { throw new Error("V394_OUTBOX_REAL_DB_IMPORT_FORBIDDEN"); });
vi.mock("/home/ubuntu/piggy-code-review/server/linePushTransport.ts", () => ({ requestLinePush: mocks.provider }));
vi.mock("/home/ubuntu/piggy-code-review/server/_core/env.ts", () => ({
  ENV: { isStaging: false, appUrl: "https://outbox-fixture.example.invalid" },
}));
vi.mock("/home/ubuntu/piggy-code-review/server/utils/logger.ts", () => ({ logger: { error: vi.fn() } }));

import { event, withTransaction } from "/home/ubuntu/piggy-code-review/server/services/mallCore.ts";
import { dispatchNotificationOutbox } from "/home/ubuntu/piggy-code-review/server/services/notificationOutbox.ts";
import { DEFAULT_PUSH_SETTINGS, PUSH_EVENT_LABELS, getLinePushSettings } from "/home/ubuntu/piggy-code-review/server/linePush.ts";

type Row = Record<string, any>;
type Table = Parameters<typeof getTableName>[0];
const dialect = new PgDialect();
const order = { id: 394, userId: 10 } as MallOrder;
const text = "付款憑證已送出，等待核款";
const safeLink = "/mall/orders/394?orderId=394";

/** Only executes the real event's specific Drizzle operations; unknown SQL throws.
 * Commit/rollback and outbox claim transitions are memory models, not PostgreSQL. */
class MemoryOutbox {
  rows: Record<string, Row[]> = {
    mall_order_events: [], notifications: [], notification_outbox: [], line_push_logs: [],
    users: [{ id: 10, isActive: true, lineUserId: "TEST_ONLY_LINE_10", notificationPrefs: { line: true } }],
  };
  transitions: string[] = [];
  failTable: string | null = null;
  commits = 0;
  rollbacks = 0;
  settings: Record<string, unknown> = { line_push_settings: {}, line_channel_access_token: "TEST_ONLY_NOT_A_TOKEN" };
  template: Row | null = null;

  table(t: Table): string {
    const name = getTableName(t);
    if (!(name in this.rows)) throw new Error(`UNSUPPORTED_MOCK_TABLE:${name}`);
    return name;
  }
  insert(t: Table) {
    const name = this.table(t);
    return { values: (values: Row) => {
      let done: Row[] | undefined;
      const apply = () => {
        if (done) return done;
        if (this.failTable === name) throw new Error("TEST_ONLY_INSERT_FAILED");
        if (name === "mall_order_events" && this.rows[name].some(r => r.orderId === values.orderId && r.dedupeKey === values.dedupeKey)) {
          done = [];
          return done;
        }
        if (name === "notification_outbox" && this.rows[name].some(r => r.notificationId === values.notificationId)) {
          throw new Error("DUPLICATE_NOTIFICATION_OUTBOX");
        }
        const row = { id: this.rows[name].length + 1, ...structuredClone(values) };
        if (name === "notification_outbox") Object.assign(row, { status: "PENDING", attempts: 0, due: true });
        this.rows[name].push(row);
        done = [structuredClone(row)];
        return done;
      };
      const chain = {
        onConflictDoNothing: () => chain,
        returning: () => Promise.resolve().then(apply),
        then: (resolve: (v: Row[]) => unknown, reject: (e: unknown) => unknown) => Promise.resolve().then(apply).then(resolve, reject),
      };
      return chain;
    } };
  }
  select(projection: Row) {
    return { from: (t: Table) => {
      expect(this.table(t)).toBe("users");
      return { where: async (condition: SQL) => {
        const query = dialect.sqlToQuery(condition);
        if (query.sql !== '"users"."id" = $1' || query.params.length !== 1) {
          throw new Error(`UNSUPPORTED_MOCK_SQL:${query.sql}`);
        }
        return this.rows.users.filter(r => r.id === query.params[0]).map(r =>
          Object.fromEntries(Object.keys(projection).map(k => [k, r[k]])));
      } };
    } };
  }
  async transaction<T>(fn: (tx: MemoryOutbox) => Promise<T>) {
    const before = structuredClone(this.rows);
    try { const value = await fn(this); this.commits++; return value; }
    catch (error) { this.rows = before; this.rollbacks++; throw error; }
  }
  claim() {
    const job = this.rows.notification_outbox.find(r => ["PENDING", "RETRY"].includes(r.status) && r.due);
    if (!job) return null;
    job.status = "SENDING";
    job.attempts++;
    this.transitions.push(`${job.id}:SENDING`);
    return structuredClone(job);
  }
  transition(id: number, status: string, details: Row = {}) {
    const job = this.rows.notification_outbox.find(r => r.id === id);
    if (!job || job.status !== "SENDING") throw new Error("INVALID_MOCK_OUTBOX_TRANSITION");
    Object.assign(job, { status, ...details });
    this.transitions.push(`${id}:${status}`);
  }
}
let db: MemoryOutbox;
let providerBodies: Row[];
let consoleSpies: ReturnType<typeof vi.spyOn>[];

beforeEach(() => {
  vi.resetAllMocks();
  globalThis.fetch = mocks.forbiddenFetch;
  mocks.forbiddenFetch.mockImplementation(() => { throw new Error("V394_OUTBOX_EXTERNAL_HTTP_FORBIDDEN"); });
  db = new MemoryOutbox();
  providerBodies = [];
  consoleSpies = [vi.spyOn(console, "log").mockImplementation(() => {}), vi.spyOn(console, "error").mockImplementation(() => {})];
  mocks.getDb.mockResolvedValue(db);
  mocks.withTransaction.mockImplementation(fn => db.transaction(fn));
  mocks.getUserById.mockImplementation(id => Promise.resolve(structuredClone(db.rows.users.find(r => r.id === id) ?? null)));
  mocks.getSettingByKey.mockImplementation(key => {
    if (!["line_push_settings", "line_channel_access_token", "site_url"].includes(key)) throw new Error(`UNSUPPORTED_MOCK_SETTING:${key}`);
    return Promise.resolve(key in db.settings ? { value: db.settings[key] } : null);
  });
  mocks.getLinePushTemplateByEvent.mockImplementation(key => {
    if (!["mall_order", "status_processing"].includes(key)) throw new Error(`UNSUPPORTED_MOCK_TEMPLATE:${key}`);
    return Promise.resolve(db.template);
  });
  mocks.claimNextNotificationOutbox.mockImplementation(() => Promise.resolve(db.claim()));
  mocks.recoverExpiredNotificationOutboxLeases.mockResolvedValue(0); // Real recovery is NEVER imported/called.
  mocks.markNotificationOutboxSent.mockImplementation(id => db.transition(id, "SENT"));
  mocks.markNotificationOutboxSkipped.mockImplementation((id, reason) => db.transition(id, "SKIPPED", { lastError: reason }));
  mocks.markNotificationOutboxRetry.mockImplementation((id, attempts, error) => db.transition(id, attempts >= 6 ? "FAILED" : "RETRY", { lastError: error, due: false }));
  mocks.provider.mockImplementation(async (init: RequestInit) => {
    expect(init.method).toBe("POST");
    const body = JSON.parse(String(init.body));
    expect(body.to).toBe("TEST_ONLY_LINE_10");
    providerBodies.push(body);
    return { ok: true, status: 200, text: async () => "" };
  });
});
afterEach(() => {
  expect(mocks.forbiddenFetch).not.toHaveBeenCalled();
  for (const spy of consoleSpies) spy.mockRestore();
});
async function emit(key = "TEST_ONLY_EVENT_KEY") {
  await withTransaction(tx => event(tx, order, 10, "PAYMENT_PROOF", text, key));
}
function firstJob() { return db.rows.notification_outbox[0]; }

// Success criteria assert repaired behavior, not the old permanent-skip defect.
describe("V394 outbox 真實事件與 dispatcher 安全回歸", () => {
  it("完整絕對 .ts DB mock 確實匹配並形成商城合法 Flex 通知與 SENT", async () => {
    await emit();
    expect(mocks.withTransaction).toHaveBeenCalledOnce();
    expect(db.rows.notifications[0]).toMatchObject({ userId: 10, title: "商城訂單通知", message: text, type: "mall", link: safeLink });
    expect(firstJob()).toMatchObject({ event: "mall_order", message: `【小跑豬】${text}`, actionUrl: safeLink, status: "PENDING" });
    await expect(dispatchNotificationOutbox(25)).resolves.toEqual({ claimed: 1, sent: 1, skipped: 0, retrying: 0 });
    expect(db.transitions).toEqual(["1:SENDING", "1:SENT"]);
    expect(mocks.recoverExpiredNotificationOutboxLeases).toHaveBeenCalledOnce();
    const flex = providerBodies[0].messages[0];
    expect(flex).toMatchObject({ type: "flex", altText: `【小跑豬】${text}`, contents: { type: "bubble" } });
    expect(flex.contents.footer.contents[0].action).toEqual({ type: "uri", label: "查看詳情", uri: `https://outbox-fixture.example.invalid${safeLink}` });
    expect(JSON.stringify(flex)).toContain(text);
    expect(JSON.stringify(flex)).not.toMatch(/集運单|集運單|會員編號|物流單號|送達|TEST_ONLY_LINE/);
    expect(db.rows.line_push_logs[0]).toMatchObject({ event: "mall_order", status: "sent", message: `【小跑豬】${text}` });
  });
  it("同一事件重播維持一筆站內通知、一筆 outbox、一次推播", async () => {
    await emit();
    await emit();
    await dispatchNotificationOutbox(25);
    await emit();
    await expect(dispatchNotificationOutbox(25)).resolves.toEqual({ claimed: 0, sent: 0, skipped: 0, retrying: 0 });
    expect(db.rows.mall_order_events).toHaveLength(1);
    expect(db.rows.notifications).toHaveLength(1);
    expect(db.rows.notification_outbox).toHaveLength(1);
    expect(mocks.provider).toHaveBeenCalledOnce();
  });
  it("outbox 寫入失敗完整 rollback，未發出通知", async () => {
    db.failTable = "notification_outbox";
    await expect(emit()).rejects.toThrow("TEST_ONLY_INSERT_FAILED");
    expect(db.rollbacks).toBe(1);
    expect(db.rows.mall_order_events).toHaveLength(0);
    expect(db.rows.notifications).toHaveLength(0);
    expect(db.rows.notification_outbox).toHaveLength(0);
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("未綁 LINE 的事件保留站內通知但不建立外部 job", async () => {
    db.rows.users[0].lineUserId = null;
    await emit();
    expect(db.rows.notifications).toHaveLength(1);
    expect(db.rows.notification_outbox).toHaveLength(0);
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ claimed: 0, sent: 0 });
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it.each([
    ["解除綁定", (d: MemoryOutbox) => { d.rows.users[0].lineUserId = null; }, "LINE account unlinked or changed"],
    ["改綁 LINE", (d: MemoryOutbox) => { d.rows.users[0].lineUserId = "TEST_ONLY_OTHER_LINE"; }, "LINE account unlinked or changed"],
    ["會員 opt-out", (d: MemoryOutbox) => { d.rows.users[0].notificationPrefs.line = false; }, "LINE member notifications disabled"],
    ["會員停用", (d: MemoryOutbox) => { d.rows.users[0].isActive = false; }, "LINE recipient unavailable"],
    ["會員不存在", (d: MemoryOutbox) => { d.rows.users = []; }, "LINE recipient unavailable"],
  ])("建立後%s，重新讀取會員 guard 並安全 SKIPPED", async (_, change, reason) => {
    await emit();
    change(db);
    await expect(dispatchNotificationOutbox(1)).resolves.toEqual({ claimed: 1, sent: 0, skipped: 1, retrying: 0 });
    expect(firstJob().lastError).toBe(reason);
    expect(db.transitions).toEqual(["1:SENDING", "1:SKIPPED"]);
    expect(db.rows.notifications).toHaveLength(1);
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("既有 null 偏好延續預設允許，email opt-out 不誤擋 LINE", async () => {
    db.rows.users[0].notificationPrefs = null;
    await emit("TEST_NULL_PREFS");
    db.rows.users[0].notificationPrefs = { email: false };
    await emit("TEST_EMAIL_PREFS");
    await expect(dispatchNotificationOutbox(25)).resolves.toMatchObject({ claimed: 2, sent: 2, skipped: 0 });
  });
  it.each([null, "", "https://external.example.invalid/mall/orders/394", "//external.example.invalid/mall/orders/394", "/mall/orders/394?orderId=395", "/mall/orders/394?redirect=https://external.example.invalid", "/mall/orders/0", "/mall/orders/394/../1", "/mall/orders/9007199254740992"])("不合法／缺少訂單 link %s 安全 skip", async link => {
    await emit();
    firstJob().actionUrl = link;
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ sent: 0, skipped: 1, retrying: 0 });
    expect(firstJob().lastError).toBe("Invalid mall order action URL");
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("合法不帶 query 的訂單 link 保留", async () => {
    await emit(); firstJob().actionUrl = "/mall/orders/394";
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ sent: 1 });
    expect(providerBodies[0].messages[0].contents.footer.contents[0].action.uri).toBe("https://outbox-fixture.example.invalid/mall/orders/394");
  });
  it("商城事件 flag 支援舊設定合併與明確停用", async () => {
    expect(DEFAULT_PUSH_SETTINGS.mall_order).toBe(true);
    expect(PUSH_EVENT_LABELS.mall_order).toBe("商城訂單通知");
    db.settings.line_push_settings = JSON.stringify({ status_processing: false });
    await expect(getLinePushSettings()).resolves.toMatchObject({ mall_order: true, status_processing: false });
    await emit(); db.settings.line_push_settings = { mall_order: false };
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ skipped: 1, retrying: 0 });
    expect(firstJob().lastError).toBe("LINE event disabled: mall_order");
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("商城模板明確停用安全 SKIPPED 而不重試", async () => {
    await emit(); db.template = { isEnabled: false };
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ skipped: 1, sent: 0, retrying: 0 });
    expect(firstJob().lastError).toBe("LINE template disabled: mall_order");
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("已配置商城模板保留真實 message 與 order link", async () => {
    await emit(); db.template = { isEnabled: true, title: "商城訂單通知", body: "通知內容：{{message}}" };
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ sent: 1, skipped: 0 });
    expect(JSON.stringify(providerBodies[0])).toContain(text);
    expect(providerBodies[0].messages[0].contents.footer.contents[0].action.uri).toBe(`https://outbox-fixture.example.invalid${safeLink}`);
  });
  it("缺少 provider token 保留 RETRY，不嘗試任何外送", async () => {
    await emit(); delete db.settings.line_channel_access_token;
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ retrying: 1, sent: 0, skipped: 0 });
    expect(firstJob().status).toBe("RETRY");
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("provider exception 到達既有嘗試上限保留 FAILED 而非假送出", async () => {
    await emit(); firstJob().attempts = 5;
    mocks.provider.mockRejectedValueOnce(new Error("TEST_ONLY_PROVIDER_EXCEPTION"));
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ retrying: 1, sent: 0, skipped: 0 });
    expect(firstJob()).toMatchObject({ status: "FAILED", attempts: 6 });
    expect(db.rows.line_push_logs[0]).toMatchObject({ event: "mall_order", status: "failed" });
  });
  it.each(["unknown_event", "status_unknown", "new_shipment_admin"])("不支援的 type %s 仍不外送", async kind => {
    await emit(); firstJob().event = kind;
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ skipped: 1, sent: 0 });
    expect(firstJob().lastError).toBe(`Unsupported LINE event: ${kind}`);
    expect(mocks.getUserById).not.toHaveBeenCalled();
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("空白商城 payload 不杜撰內容，安全 skip", async () => {
    await emit(); firstJob().message = "  ";
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ skipped: 1, sent: 0 });
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("provider 暫時失敗會 RETRY，待可用時送達而非永久 skip", async () => {
    await emit();
    mocks.provider.mockResolvedValueOnce({ ok: false, status: 503, text: async () => "TEST_ONLY_UNAVAILABLE" }).mockResolvedValueOnce({ ok: false, status: 503, text: async () => "TEST_ONLY_UNAVAILABLE" });
    await expect(dispatchNotificationOutbox(1)).resolves.toEqual({ claimed: 1, sent: 0, skipped: 0, retrying: 1 });
    expect(firstJob()).toMatchObject({ status: "RETRY", attempts: 1, due: false });
    firstJob().due = true;
    await expect(dispatchNotificationOutbox(1)).resolves.toEqual({ claimed: 1, sent: 1, skipped: 0, retrying: 0 });
    expect(db.transitions).toEqual(["1:SENDING", "1:RETRY", "1:SENDING", "1:SENT"]);
    expect(db.rows.notifications).toHaveLength(1);
  });
  it("會員重新查詢失敗不假送出，持久化 RETRY", async () => {
    await emit(); mocks.getUserById.mockRejectedValueOnce(new Error("TEST_ONLY_READ_FAILED"));
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ retrying: 1, sent: 0, skipped: 0 });
    expect(firstJob()).toMatchObject({ status: "RETRY", lastError: "TEST_ONLY_READ_FAILED" });
    expect(mocks.provider).not.toHaveBeenCalled();
  });
  it("集運既有支援事件與 bounded drain 不變", async () => {
    await emit("TEST_1"); await emit("TEST_2");
    firstJob().event = "status_processing";
    firstJob().message = "集運單已裝櫃";
    firstJob().actionUrl = "/dashboard/shipments?shipmentId=42";
    await expect(dispatchNotificationOutbox(1)).resolves.toMatchObject({ claimed: 1, sent: 1 });
    expect(providerBodies[0].messages[0].contents.footer.contents[0].action.uri).toBe("https://outbox-fixture.example.invalid/dashboard/shipments?shipmentId=42");
    expect(db.rows.notification_outbox[1].status).toBe("PENDING");
    expect(mocks.getUserById).not.toHaveBeenCalled();
  });
});
