import React, { act } from "react";
import type { Root } from "react-dom/client";
import { createRequire } from "node:module";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  adjustmentDraft,
  coinAdjustmentStorageKey,
  parsePendingAdjustment,
  validAdjustmentReceipt,
  type AdjustmentPayload,
  type PendingAdjustment,
} from "../client/src/lib/coinAdminAdjustment";

// Reuse the existing isolated DOM installation: no added dependencies, server, DB or HTTP.
const { JSDOM } = createRequire(import.meta.url)(
  "/home/ubuntu/reports/pkg-fix-20261130/tools/users-qa/node_modules/jsdom"
) as {
  JSDOM: new (
    html: string,
    options: { url: string; pretendToBeVisual: boolean }
  ) => { window: Window & typeof globalThis };
};
const h = vi.hoisted(() => ({
  user: {
    id: 11,
    role: "admin",
    isActive: true,
    memberNo: "RP0011",
    name: "合成管理員",
  } as any,
  scope: { accountId: 11, epoch: 1 } as {
    accountId: number | null;
    epoch: number;
  },
  error: null as unknown,
  loading: false,
  me: vi.fn(),
  accounts: vi.fn(),
  account: vi.fn(),
  adjust: vi.fn(),
  task: vi.fn(),
  options: [] as any[],
}));
vi.mock("../client/src/_core/hooks/useAuth", () => ({
  useAuth: () => ({
    user: h.user,
    error: h.error,
    loading: h.loading,
    sessionScope: h.scope,
    isCurrentSession: (s: any) =>
      s.accountId === h.scope.accountId && s.epoch === h.scope.epoch,
    refresh: h.me,
  }),
}));
vi.mock("../client/src/lib/v402WH/useWHRead", () => ({
  useWHSession: () => h.scope,
}));
vi.mock("../client/src/lib/v402W0/session", () => ({
  isCurrentWebSession: (s: any) =>
    s.accountId === h.scope.accountId && s.epoch === h.scope.epoch,
}));
vi.mock("../client/src/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      piggyCoins: {
        adminAccounts: { fetch: h.accounts },
        adminAccount: { fetch: h.account },
        task: { fetch: h.task },
      },
    }),
    piggyCoins: {
      adminAdjust: {
        useMutation: (o: any) => {
          h.options.push(o);
          return { mutateAsync: h.adjust, isPending: false };
        },
      },
    },
  },
}));
const a = { id: 201, memberNo: "RP0201", name: "合成甲" },
  b = { id: 202, memberNo: "RP0202", name: "合成乙" };
const receiptId = "11111111-1111-4111-8111-111111111111",
  ledgerId = "22222222-2222-4222-8222-222222222222";
const actor = () => ({
  id: h.user.id,
  memberNo: h.user.memberNo,
  name: h.user.name,
});
function record(patch: Partial<PendingAdjustment> = {}): PendingAdjustment {
  return {
    version: 1,
    actor: actor(),
    user: a,
    unit: "COIN_V1",
    payload: {
      requestId: "admin-adjust:synthetic-original-001",
      userId: a.id,
      deltaCoins: 7,
      expectedBalanceCoins: 40,
      note: "合成調整備註",
    },
    ...patch,
  };
}
const result = (p: AdjustmentPayload = record().payload) => ({
  state: "CONFIRMED",
  receiptId,
  ledgerId,
  userId: p.userId,
  deltaCoins: p.deltaCoins,
  balanceBeforeCoins: p.expectedBalanceCoins,
  balanceCoins: p.expectedBalanceCoins + p.deltaCoins,
  unit: "COIN_V1",
  note: p.note,
  operatorId: h.user?.id ?? 11,
  operatorMemberNo: h.user?.memberNo ?? "RP0011",
  operatorName: h.user?.name ?? "合成管理員",
});
const account = (
  input: any,
  balanceCoins = 40,
  items: any[] = [],
  total = items.length
) => ({
  user: input.userId === b.id ? b : a,
  balanceCoins,
  unit: "COIN_V1",
  items,
  page: input.page ?? 1,
  pageSize: input.pageSize ?? 20,
  total,
});
const deferred = <T,>() => {
  let resolve!: (v: T) => void, reject!: (e: Error) => void;
  const promise = new Promise<T>((r, j) => {
    resolve = r;
    reject = j;
  });
  return { promise, resolve, reject };
};
let dom: { window: Window & typeof globalThis },
  root: Root,
  host: HTMLDivElement;
let createRoot: typeof import("react-dom/client").createRoot;
let Component: typeof import("../client/src/components/CoinManualAdjustmentAdmin").CoinManualAdjustmentAdmin;
const saved = new Map<string, PropertyDescriptor | undefined>();
const text = () => host.textContent ?? "";
const stored = () => window.localStorage.getItem(coinAdjustmentStorageKey(11));
const btn = (label: string) => {
  const v = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(
    n => n.textContent === label
  );
  expect(v, `Missing ${label}: ${text()}`).toBeTruthy();
  return v!;
};
async function drain() {
  await act(async () => {
    for (let i = 0; i < 18; i++) await Promise.resolve();
  });
}
async function render() {
  await act(async () => root.render(<Component />));
  await drain();
}
async function click(label: string) {
  await act(async () => btn(label).click());
  await drain();
}
async function fill(label: string, value: string) {
  const n = host.querySelector<HTMLInputElement | HTMLTextAreaElement>(
    `[aria-label="${label}"]`
  )!;
  expect(n, label).toBeTruthy();
  await act(async () => {
    const p =
      n instanceof dom.window.HTMLTextAreaElement
        ? dom.window.HTMLTextAreaElement.prototype
        : dom.window.HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(p, "value")!.set!.call(n, value);
    n.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  });
  await drain();
}
async function select(u = a) {
  await fill("會員編號（RP）或姓名", u.memberNo);
  await click("搜尋會員");
  await click(`選定 ${u.memberNo} · ${u.name} (#${u.id})`);
}
const previewLabel = "預覽調整",
  sendLabel = "確認調整",
  taskLabel = "查詢調整結果";
async function preview(amount = "7", note = "合成調整備註", minus = false) {
  if (!host.querySelector("#coin-adjust-search")) await render();
  await select();
  if (minus) await click("扣減小豬幣");
  await fill("調整幣數（正整數）", amount);
  await fill("調整備註", note);
  await click(previewLabel);
}
async function remount() {
  await act(async () => root.unmount());
  root = createRoot(host);
  await render();
}
async function pull() {
  const card = host.querySelector("#coin-manual-adjustment")!;
  const fire = (name: string, y: number) => {
    const e = new dom.window.Event(name, { bubbles: true });
    Object.defineProperty(e, "touches", { value: [{ clientY: y }] });
    card.dispatchEvent(e);
  };
  await act(async () => {
    fire("touchstart", 0);
    fire("touchmove", 80);
    fire("touchend", 80);
  });
  await drain();
}
beforeAll(async () => {
  dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/admin/piggy-coins",
    pretendToBeVisual: true,
  });
  for (const key of [
    "window",
    "document",
    "navigator",
    "DocumentFragment",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLButtonElement",
    "HTMLTextAreaElement",
    "Element",
    "Node",
    "Event",
    "MouseEvent",
    "CustomEvent",
    "MutationObserver",
    "getComputedStyle",
    "localStorage",
    "IS_REACT_ACT_ENVIRONMENT",
  ]) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value:
        key === "IS_REACT_ACT_ENVIRONMENT"
          ? true
          : Reflect.get(dom.window, key),
    });
  }
  ({ createRoot } = await import("react-dom/client"));
  ({ CoinManualAdjustmentAdmin: Component } = await import(
    "../client/src/components/CoinManualAdjustmentAdmin"
  ));
});
beforeEach(() => {
  window.localStorage.clear();
  h.scope = { accountId: 11, epoch: 1 };
  h.user = {
    id: 11,
    role: "admin",
    isActive: true,
    memberNo: "RP0011",
    name: "合成管理員",
  };
  h.error = null;
  h.loading = false;
  h.options = [];
  h.me
    .mockReset()
    .mockImplementation(async () => ({ data: { ...h.user }, error: null }));
  h.accounts.mockReset().mockResolvedValue({ items: [a, b] });
  h.account.mockReset().mockImplementation(async input => account(input));
  h.adjust.mockReset().mockImplementation(async input => result(input));
  h.task.mockReset().mockResolvedValue({ state: "UNKNOWN" });
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  vi.restoreAllMocks();
});
afterAll(() => {
  for (const [key, descriptor] of Array.from(saved.entries())) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor);
    else Reflect.deleteProperty(globalThis, key);
  }
  dom.window.close();
});

describe("admin manual COIN_V1 adjustment real DOM", () => {
  it("requires a trimmed 1..1000 note and positive whole amount; preview is read-only", async () => {
    await preview("7", "   ");
    expect(text()).toContain("調整備註必填");
    expect(h.adjust).not.toHaveBeenCalled();
    await fill("調整備註", "x".repeat(1001));
    await click(previewLabel);
    expect(text()).toContain("調整備註必填");
    for (const v of ["0", "1.1", "-1", "1e2", "01", "9000000000001"]) {
      await fill("調整備註", "有效備註");
      await fill("調整幣數（正整數）", v);
      await click(previewLabel);
      expect(host.querySelector('[aria-label="調整確認摘要"]')).toBeNull();
    }
    await fill("調整幣數（正整數）", "1");
    await fill("調整備註", " x ");
    await click(previewLabel);
    expect(text()).toContain("變化 +1 幣");
    expect(text()).toContain("備註：x");
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("plus exact fresh preview then persist full actor/payload before one send; receipt and note remain", async () => {
    await preview();
    expect(text()).toContain("調整前 40 幣 → 調整後 47 幣");
    expect(text()).toContain("操作人：RP0011 · 合成管理員");
    h.adjust.mockImplementation(async input => {
      const p = parsePendingAdjustment(stored()!, 11);
      expect(p.payload).toEqual(input);
      expect(p.actor).toEqual(actor());
      expect(p.user).toEqual(a);
      return result(input);
    });
    await click(sendLabel);
    expect(h.adjust).toHaveBeenCalledTimes(1);
    expect(h.account.mock.calls.length).toBeGreaterThanOrEqual(4);
    expect(stored()).toBeNull();
    expect(text()).toContain("調整完成紀錄");
    expect(text()).toContain(receiptId);
    expect(
      (host.querySelector('[aria-label="調整備註"]') as HTMLTextAreaElement)
        .value
    ).toBe("合成調整備註");
    expect(h.options.every(v => v.retry === false)).toBe(true);
  });
  it("minus uses negative exact delta and refuses insufficient balance", async () => {
    await preview("41", "合成扣減", true);
    expect(text()).toContain("扣減後不可為負數");
    expect(h.adjust).not.toHaveBeenCalled();
    await fill("調整幣數（正整數）", "40");
    await click(previewLabel);
    expect(text()).toContain("調整後 0 幣；變化 -40 幣");
    await click(sendLabel);
    expect(h.adjust.mock.calls[0][0].deltaCoins).toBe(-40);
  });
  it("latest balance changed at confirmation cancels preview without persisting or sending", async () => {
    await preview();
    h.account.mockImplementation(async input => account(input, 41));
    await click(sendLabel);
    expect(text()).toContain("餘額已更新");
    expect(stored()).toBeNull();
    expect(h.adjust).not.toHaveBeenCalled();
    expect(host.querySelector('[aria-label="調整確認摘要"]')).toBeNull();
  });
  it("editing direction/amount/note invalidates exact preview", async () => {
    await preview();
    await fill("調整備註", "修改備註");
    expect(host.querySelector('[aria-label="調整確認摘要"]')).toBeNull();
    await click(previewLabel);
    await fill("調整幣數（正整數）", "8");
    expect(host.querySelector('[aria-label="調整確認摘要"]')).toBeNull();
    await click(previewLabel);
    await click("扣減小豬幣");
    expect(host.querySelector('[aria-label="調整確認摘要"]')).toBeNull();
  });
  it("synchronous duplicate clicks dispatch once; lost response keeps original payload pending", async () => {
    const d = deferred<any>();
    h.adjust.mockReturnValue(d.promise);
    await preview();
    const button = btn(sendLabel);
    await act(async () => {
      button.click();
      button.click();
    });
    await drain();
    expect(h.adjust).toHaveBeenCalledTimes(1);
    const original = stored();
    await act(async () => d.reject(new Error("合成回應遺失")));
    await drain();
    expect(text()).toContain("調整結果尚未確認");
    expect(stored()).toBe(original);
    expect(btn(previewLabel).disabled).toBe(true);
    await click(taskLabel);
    expect(h.task).toHaveBeenCalledWith(
      { requestId: JSON.parse(original!).payload.requestId },
      expect.objectContaining({ retry: false })
    );
    expect(stored()).toBe(original);
    expect(h.adjust).toHaveBeenCalledTimes(1);
  });
  it("restores durable pending and only queries original task; UNKNOWN and repeated reads never unlock", async () => {
    const p = record();
    window.localStorage.setItem(
      coinAdjustmentStorageKey(11),
      JSON.stringify(p)
    );
    await render();
    expect(h.task).toHaveBeenCalledTimes(1);
    expect(h.adjust).not.toHaveBeenCalled();
    expect(text()).toContain("原備註：合成調整備註");
    await click(taskLabel);
    await remount();
    expect(h.task).toHaveBeenCalledTimes(3);
    expect(stored()).toBe(JSON.stringify(p));
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("confirmed original task validates exact receipt, unlocks and fresh reads without mutation", async () => {
    const p = record();
    window.localStorage.setItem(
      coinAdjustmentStorageKey(11),
      JSON.stringify(p)
    );
    h.task.mockResolvedValue({
      state: "CONFIRMED",
      receipt: result(p.payload),
    });
    await render();
    expect(stored()).toBeNull();
    expect(text()).toContain("調整完成紀錄");
    expect(h.account).toHaveBeenCalled();
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it.each([
    "receiptId",
    "ledgerId",
    "userId",
    "operatorId",
    "operatorMemberNo",
    "operatorName",
    "deltaCoins",
    "note",
    "balanceBeforeCoins",
    "balanceCoins",
    "unit",
    "requestId",
    "operation",
  ])(
    "rejects mismatching confirmed receipt field %s and keeps pending",
    async field => {
      const p = record(),
        r: any = result();
      r[field] = typeof r[field] === "number" ? r[field] + 1 : "WRONG";
      window.localStorage.setItem(
        coinAdjustmentStorageKey(11),
        JSON.stringify(p)
      );
      h.task.mockResolvedValue({ state: "CONFIRMED", receipt: r });
      await render();
      expect(stored()).toBe(JSON.stringify(p));
      expect(text()).toContain("資料尚未確認");
      expect(host.querySelector('[aria-label="調整完成紀錄"]')).toBeNull();
      expect(h.adjust).not.toHaveBeenCalled();
    }
  );
  it("invalid mutation receipt and unstructured financial BAD_REQUEST stay pending", async () => {
    await preview();
    h.adjust.mockResolvedValue({ ...result(), unit: "POINTS" });
    await click(sendLabel);
    expect(stored()).not.toBeNull();
    expect(text()).toContain("調整結果尚未確認");
    h.task.mockRejectedValue(new Error("timeout"));
    await click(taskLabel);
    expect(stored()).not.toBeNull();
    expect(h.adjust).toHaveBeenCalledTimes(1);
  });
  it("definite Zod input rejection releases draft but generic financial rejection does not", async () => {
    await preview();
    h.adjust.mockRejectedValue({
      data: { code: "BAD_REQUEST" },
      message: JSON.stringify([
        { code: "too_big", path: ["note"], message: "調整備註不得超過1000字" },
      ]),
    });
    await click(sendLabel);
    expect(stored()).toBeNull();
    expect(text()).toContain("輸入資料不符");
    await fill("調整備註", "另一合成備註");
    await click(previewLabel);
    h.adjust.mockRejectedValue({
      data: { code: "BAD_REQUEST" },
      message: "一般金融拒絕",
    });
    await click(sendLabel);
    expect(stored()).not.toBeNull();
    expect(btn(previewLabel).disabled).toBe(true);
  });
  it.each([
    ["CONFLICT", "會員餘額已變更，請重新查詢後再調整"],
    ["BAD_REQUEST", "扣減後餘額不得為負數"],
    ["BAD_REQUEST", "調整後餘額超出可用範圍"],
    ["NOT_FOUND", "會員不存在或已停用"],
  ])(
    "exact rollback %s/%s permits edited draft after fresh read, without retry",
    async (code, message) => {
      await preview();
      const before = h.account.mock.calls.length;
      h.adjust.mockRejectedValue({ data: { code }, message });
      await click(sendLabel);
      expect(stored()).toBeNull();
      expect(text()).toContain("本次未調整");
      expect(h.account.mock.calls.length).toBe(before + 2);
      expect(h.adjust).toHaveBeenCalledTimes(1);
      expect(btn(previewLabel).disabled).toBe(false);
      await fill("調整備註", "改稿備註");
      await click(previewLabel);
      expect(text()).toContain("備註：改稿備註");
      expect(h.adjust).toHaveBeenCalledTimes(1);
    }
  );
  it.each([
    ["CONFLICT", "操作識別碼已用於不同調整，請查詢原收據"],
    ["CONFLICT", "一般衝突"],
    ["BAD_REQUEST", "會員餘額已變更，請重新查詢後再調整"],
    ["NOT_FOUND", "會員不存在或已停用 extra"],
  ])(
    "non-whitelisted rejection %s/%s remains pending",
    async (code, message) => {
      await preview();
      h.adjust.mockRejectedValue({ data: { code }, message });
      await click(sendLabel);
      expect(stored()).not.toBeNull();
      expect(btn(previewLabel).disabled).toBe(true);
      expect(h.adjust).toHaveBeenCalledTimes(1);
    }
  );
  it("persistence write failure or failed readback means no send", async () => {
    await preview();
    const spy = vi
      .spyOn(dom.window.Storage.prototype, "setItem")
      .mockImplementation(() => {
        throw Error("合成儲存失敗");
      });
    await click(sendLabel);
    expect(h.adjust).not.toHaveBeenCalled();
    expect(text()).toContain("暫時無法送出");
    spy.mockRestore();
    await remount();
    await preview();
    vi.spyOn(dom.window.Storage.prototype, "setItem").mockImplementation(
      () => {}
    );
    await click(sendLabel);
    expect(h.adjust).not.toHaveBeenCalled();
    expect(text()).toContain("暫時無法送出");
  });
  it("corrupted or different actor pending never sends or discards the old lock", async () => {
    const bad = JSON.stringify(record({ actor: { ...actor(), id: 12 } }));
    window.localStorage.setItem(coinAdjustmentStorageKey(11), bad);
    await render();
    expect(text()).toContain("暫時無法送出");
    expect(stored()).toBe(bad);
    expect(h.task).not.toHaveBeenCalled();
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("another stored pending blocks sending without overwriting it", async () => {
    await preview();
    const p = JSON.stringify(record());
    window.localStorage.setItem(coinAdjustmentStorageKey(11), p);
    await click(sendLabel);
    expect(h.adjust).not.toHaveBeenCalled();
    expect(stored()).toBe(p);
    expect(text()).toContain("暫時無法送出");
  });
  it("query failure never presents zero balance or empty history as fact", async () => {
    h.account.mockRejectedValue(new Error("合成讀取失敗"));
    await render();
    await select();
    expect(text()).toContain("讀取失敗不代表零餘額");
    expect(text()).not.toContain("小豬幣餘額：0");
    expect(text()).not.toContain("此篩選沒有流水記錄");
    expect(btn(previewLabel).disabled).toBe(true);
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("latest read failure does not allow preview or send", async () => {
    await render();
    await select();
    await fill("調整幣數（正整數）", "7");
    await fill("調整備註", "合成備註");
    h.account.mockRejectedValue(new Error("latest query failure"));
    await click(previewLabel);
    expect(text()).toContain("資料尚未確認");
    expect(host.querySelector('[aria-label="調整確認摘要"]')).toBeNull();
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("search text changes hide previous member, results, balance and receipt; delayed search is ignored", async () => {
    await preview();
    await click(sendLabel);
    const d = deferred<any>();
    h.accounts.mockReturnValue(d.promise);
    await fill("會員編號（RP）或姓名", "甲");
    await click("搜尋會員");
    await fill("會員編號（RP）或姓名", "乙");
    expect(text()).not.toContain("已選定會員");
    expect(text()).not.toContain("調整完成紀錄");
    expect(text()).not.toContain("小豬幣餘額");
    await act(async () => d.resolve({ items: [a] }));
    await drain();
    expect(text()).not.toContain("選定 RP0201");
  });
  it("member switching hides old account immediately and rejects late old reads", async () => {
    await render();
    await select();
    const d = deferred<any>();
    h.account.mockImplementation(input =>
      input.userId === a.id ? d.promise : Promise.resolve(account(input, 99))
    );
    await click("管理員調整記錄");
    await click("選定 RP0202 · 合成乙 (#202)");
    expect(text()).toContain("小豬幣餘額：99");
    await act(async () =>
      d.resolve(account({ userId: a.id, page: 1, pageSize: 20 }, 777))
    );
    await drain();
    expect(text()).not.toContain("777");
    expect(text()).toContain("已選定會員：RP0202");
  });
  it("month, ADMIN_ADJUST and page are passed through; historical operator/note/balances/time shown past 100", async () => {
    h.account.mockImplementation(async input =>
      account(
        input,
        40,
        [
          {
            id: `history-${input.page}`,
            kind: "ADMIN_ADJUST",
            deltaCoins: -2,
            balanceCoins: 40,
            createdAt: "2026-12-14T02:03:04Z",
            metadata: {
              note: `歷史備註-${input.page}`,
              operatorId: 11,
              operatorMemberNo: "RP0011",
              operatorName: "歷史管理員",
              balanceBeforeCoins: 42,
            },
          },
        ],
        145
      )
    );
    await render();
    await select();
    await fill("客戶流水月份（台灣）", "2026-12");
    await click("管理員調整記錄");
    for (let i = 0; i < 6; i++) await click("下一頁客戶流水");
    expect(h.account.mock.calls.at(-1)![0]).toEqual({
      userId: 201,
      month: "2026-12",
      kind: "ADMIN_ADJUST",
      page: 7,
      pageSize: 20,
    });
    expect(text()).toContain("共 145 筆");
    expect(text()).toContain("歷史備註-7");
    expect(text()).toContain("歷史管理員");
    expect(text()).toContain("調整前 42 幣 → 調整後 40 幣");
    expect(text()).toContain("2026-12-14 10:03");
    expect(btn("下一頁客戶流水").disabled).toBe(false);
    await click("下一頁客戶流水");
    expect(btn("下一頁客戶流水").disabled).toBe(true);
    await click("上一頁客戶流水");
    expect(text()).toContain("歷史備註-7");
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("pull refresh reuses original hook and only reads; pending pull only checks original task", async () => {
    await render();
    await select();
    const before = h.account.mock.calls.length;
    await pull();
    expect(h.account.mock.calls.length).toBe(before + 1);
    expect(h.adjust).not.toHaveBeenCalled();
    await fill("調整幣數（正整數）", "7");
    await fill("調整備註", "合成調整備註");
    await click(previewLabel);
    h.adjust.mockRejectedValue(new Error("UNKNOWN"));
    await click(sendLabel);
    await pull();
    expect(h.task).toHaveBeenCalledTimes(1);
    expect(h.adjust).toHaveBeenCalledTimes(1);
    expect(stored()).not.toBeNull();
    expect(text()).not.toContain("重新整理");
  });
  it.each(["epoch", "actor", "authError", "logout"])(
    "late pending mutation is discarded across %s without showing receipt or unlocking",
    async mode => {
      const d = deferred<any>();
      h.adjust.mockReturnValue(d.promise);
      await preview();
      await click(sendLabel);
      const original = stored(),
        p = h.adjust.mock.calls[0][0];
      if (mode === "epoch") h.scope = { ...h.scope, epoch: 2 };
      if (mode === "actor") {
        h.scope = { accountId: 12, epoch: 2 };
        h.user = { ...h.user, id: 12, memberNo: "RP0012" };
      }
      if (mode === "authError") h.error = new Error("auth stale");
      if (mode === "logout") {
        h.user = null;
        h.scope = { accountId: null, epoch: 2 };
      }
      await render();
      await act(async () =>
        d.resolve({
          ...result(p),
          operatorId: 11,
          operatorMemberNo: "RP0011",
          operatorName: "合成管理員",
        })
      );
      await drain();
      expect(stored()).toBe(original);
      expect(text()).not.toContain("調整完成紀錄");
      expect(text()).not.toContain(receiptId);
    }
  );
  it("me delayed after epoch change never reaches mutation, even with an old preview click", async () => {
    await preview();
    const d = deferred<any>();
    h.me.mockReturnValue(d.promise);
    await click(sendLabel);
    h.scope = { ...h.scope, epoch: 2 };
    await render();
    await act(async () => d.resolve({ data: h.user }));
    await drain();
    expect(h.adjust).not.toHaveBeenCalled();
    expect(stored()).toBeNull();
  });
  it("late task after actor switch cannot show old receipt or remove actor-specific pending", async () => {
    const p = record(),
      d = deferred<any>();
    window.localStorage.setItem(
      coinAdjustmentStorageKey(11),
      JSON.stringify(p)
    );
    h.task.mockReturnValue(d.promise);
    await render();
    h.user = { ...h.user, id: 12, memberNo: "RP0012" };
    h.scope = { accountId: 12, epoch: 2 };
    await render();
    await act(async () =>
      d.resolve({
        state: "CONFIRMED",
        receipt: {
          ...result(p.payload),
          operatorId: 11,
          operatorMemberNo: "RP0011",
          operatorName: "合成管理員",
        },
      })
    );
    await drain();
    expect(stored()).toBe(JSON.stringify(p));
    expect(text()).not.toContain("原會員：RP0201");
    expect(text()).not.toContain(receiptId);
  });
  it.each(["user", "warehouse", "inactive", "loading", "error"])(
    "original role gate denies %s",
    async mode => {
      if (mode === "user" || mode === "warehouse")
        h.user = {
          ...h.user,
          role: "user",
          permissions: mode === "warehouse" ? ["warehouses"] : [],
        };
      if (mode === "inactive") h.user.isActive = false;
      if (mode === "loading") h.loading = true;
      if (mode === "error") h.error = new Error("me unavailable");
      await render();
      expect(text()).toBe("");
      expect(h.accounts).not.toHaveBeenCalled();
      expect(h.adjust).not.toHaveBeenCalled();
      expect(h.task).not.toHaveBeenCalled();
    }
  );
  it.each([
    { unit: "POINTS" },
    { balanceCoins: undefined },
    { balanceCoins: -1 },
    { items: [null] },
    { user: b },
    { page: 99 },
    { total: -1 },
  ])(
    "malformed account DTO never becomes a zero or usable account: %j",
    async patch => {
      h.account.mockImplementation(async input => ({
        ...account(input),
        ...patch,
      }));
      await render();
      await select();
      expect(text()).toContain("讀取失敗不代表零餘額");
      expect(text()).not.toContain("小豬幣餘額：");
      expect(btn(previewLabel).disabled).toBe(true);
    }
  );
  it("a late latest read cannot restore preview after switching away and back to same member", async () => {
    await render();
    await select();
    await fill("調整幣數（正整數）", "7");
    await fill("調整備註", "合成備註");
    const d = deferred<any>();
    h.account.mockImplementationOnce(() => d.promise);
    await click(previewLabel);
    await click("選定 RP0202 · 合成乙 (#202)");
    await click("選定 RP0201 · 合成甲 (#201)");
    await act(async () =>
      d.resolve(account({ userId: 201, page: 1, pageSize: 20 }, 40))
    );
    await drain();
    expect(host.querySelector('[aria-label="調整確認摘要"]')).toBeNull();
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("failed page read hides previous history rather than showing an old page or empty fact", async () => {
    h.account.mockImplementation(async input =>
      account(
        input,
        40,
        [
          {
            id: "old-page",
            kind: "ADMIN_ADJUST",
            deltaCoins: 2,
            balanceCoins: 40,
            createdAt: "2026-12-01T00:00:00Z",
            metadata: { note: "不可當新頁資料" },
          },
        ],
        45
      )
    );
    await render();
    await select();
    expect(text()).toContain("不可當新頁資料");
    h.account.mockRejectedValue(new Error("page failed"));
    await click("下一頁客戶流水");
    expect(text()).not.toContain("不可當新頁資料");
    expect(text()).not.toContain("此篩選沒有流水記錄");
    expect(text()).toContain("讀取失敗");
  });
  it("pending task timeout and changed balances never imply confirmation or retry", async () => {
    const p = record();
    window.localStorage.setItem(
      coinAdjustmentStorageKey(11),
      JSON.stringify(p)
    );
    h.account.mockImplementation(async input => account(input, 47));
    h.task.mockRejectedValue(new Error("timeout"));
    await render();
    expect(stored()).toBe(JSON.stringify(p));
    expect(text()).not.toContain("調整完成紀錄");
    expect(h.adjust).not.toHaveBeenCalled();
    h.task.mockResolvedValue({ state: "UNKNOWN" });
    await click(taskLabel);
    expect(stored()).toBe(JSON.stringify(p));
    expect(h.adjust).not.toHaveBeenCalled();
  });
  it("new card business copy never displays units, protocol states, locks or raw transport", async () => {
    await preview();
    expect(text()).toContain("確認調整內容");
    expect(text()).not.toMatch(/COIN_V1|UNKNOWN|原請求|鎖|識別|可信|唯讀/);
    h.adjust.mockRejectedValue(
      new Error("HTTP 500 SQL password INTERNAL_SERVER_ERROR")
    );
    await click(sendLabel);
    expect(text()).toContain("調整結果待確認");
    expect(text()).toContain("請查詢原操作結果，勿重複送出。");
    expect(text()).not.toMatch(
      /COIN_V1|UNKNOWN|原請求|鎖|識別|可信|唯讀|HTTP|SQL|password|INTERNAL_SERVER_ERROR/
    );
  });
  it("pure helper boundaries and persistent payload validation are actual production helpers", () => {
    expect(adjustmentDraft("1", "plus", "x".repeat(1000), 0).balanceCoins).toBe(
      1
    );
    expect(() => adjustmentDraft("1", "plus", "x", 9_000_000_000_000)).toThrow(
      "安全範圍"
    );
    expect(parsePendingAdjustment(JSON.stringify(record()), 11)).toEqual(
      record()
    );
    for (const payload of [
      { ...record().payload, note: " " },
      { ...record().payload, deltaCoins: 0 },
      { ...record().payload, userId: 999 },
      { ...record().payload, extra: true },
    ])
      expect(() =>
        parsePendingAdjustment(JSON.stringify({ ...record(), payload }), 11)
      ).toThrow();
    expect(validAdjustmentReceipt(result(), record())).toBe(true);
  });
});
