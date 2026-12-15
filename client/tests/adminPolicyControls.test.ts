import { describe, expect, it } from "vitest";
import {
  exactMoneyInput,
  displayMoneyInput,
  exactUnits,
  displayUnits,
  taiwanDateTime,
  taiwanDateTimeToISO,
  policyDraft,
  coinPolicy,
  wholeCoinRules,
  policyStatus,
} from "../src/lib/adminPolicyControls";
describe("管理控件精確轉換", () => {
  it.each([
    ["0.29", 2, 29],
    ["1234.56", 2, 123456],
    ["0.5", 2, 50],
    ["1.2345", 4, 12345],
    ["90071992547409.91", 2, Number.MAX_SAFE_INTEGER],
    ["", 2, null],
  ])("exact %s", (raw, decimals, n) => {
    expect(exactUnits(raw, decimals)).toBe(n);
    if (n !== null)
      expect(exactUnits(displayUnits(n, decimals), decimals)).toBe(n);
  });
  it.each(["1.001", "1e3", "NaN", "-1", " 1", "1.", "90071992547409.92"])(
    "reject %s",
    raw => expect(() => exactUnits(raw, 2)).toThrow()
  );
  it("UTC+8 不依瀏覽器 timezone，保秒及毫秒且正確跨日", () => {
    expect(taiwanDateTimeToISO("2099-01-02T00:30")).toBe(
      "2099-01-01T16:30:00.000Z"
    );
    expect(taiwanDateTime("2099-01-01T16:30:20.123Z")).toBe(
      "2099-01-02T00:30:20.123"
    );
    expect(
      taiwanDateTimeToISO(taiwanDateTime("2099-01-01T16:30:20.123Z"))
    ).toBe("2099-01-01T16:30:20.123Z");
  });
  it.each([
    "2099-02-29T00:00",
    "2099-02-30T00:00",
    "2099-13-01T00:00",
    "2099-01-01T24:00",
    "2099-01-01T00:60",
    "garbage",
  ])("date invalid %s", raw =>
    expect(() => taiwanDateTimeToISO(raw)).toThrow()
  );
  it("既有日 immutable，首次日不可回溯，關閉可保 null", () => {
    const old = { enabled: false, effectiveAt: "2020-01-01T00:00:00.123Z" };
    expect(policyDraft(old, true, "2020-01-01T08:00:00.123")).toEqual({
      ...old,
      enabled: true,
    });
    expect(() => policyDraft(old, false, "")).toThrow(/固定/);
    expect(() =>
      policyDraft(
        { enabled: false, effectiveAt: null },
        true,
        "2020-01-01T08:00"
      )
    ).toThrow(/早於/);
    expect(
      policyDraft({ enabled: false, effectiveAt: null }, false, "")
    ).toEqual({ enabled: false, effectiveAt: null });
  });
  it("首次 null OFF 而獨立方案不需 master", () => {
    const r = {
      revision: 1,
      enabled: false,
      effectiveAt: null,
      activities: [],
      dailyRewards: null,
      newcomer: { registrationVouchers: null },
    };
    expect(wholeCoinRules(r)).toMatchObject({
      expectedRevision: 1,
      dailyRewards: { enabled: false, effectiveAt: null },
      newcomerVouchers: { enabled: false, effectiveAt: null },
    });
    expect(coinPolicy(r, "dailyRewards").enabled).toBe(false);
    expect(
      policyStatus({ enabled: true, effectiveAt: "2020-01-01T00:00:00.000Z" })
    ).toBe("已生效");
  });
});
describe("金額輸入不顯小數且精確保存", () => {
  it.each([
    ["3600", 360000],
    ["0", 0],
    ["00012", 1200],
    ["101元", 10100],
    ["", null],
  ])("整數元 %s", (raw, cents) => {
    expect(exactMoneyInput(raw)).toBe(cents);
  });
  it.each([
    ["101元1分", 10101],
    ["123元45分", 12345],
    ["0元1分", 1],
    ["0元99分", 99],
    ["1元00分", 100],
    ["90071992547409元91分", Number.MAX_SAFE_INTEGER],
  ])("有意元分輸入 %s", (raw, cents) => {
    expect(exactMoneyInput(raw)).toBe(cents);
  });
  it.each([
    "123.45",
    "3600.00",
    "1.001",
    "-1",
    "1e3",
    "NaN",
    " 1",
    "1 ",
    "1.",
    "101元100分",
    "101元-1分",
    "101元1.5分",
    "101元分",
    "1分",
    "101元1分餘",
    "90071992547410",
    "90071992547409元92分",
  ])("非法金額 %s 不默默 round", raw => {
    expect(() => exactMoneyInput(raw)).toThrow();
  });
  it.each([
    0,
    1,
    9,
    10,
    45,
    99,
    100,
    101,
    10099,
    10100,
    10101,
    Number.MAX_SAFE_INTEGER - 1,
    Number.MAX_SAFE_INTEGER,
  ])("cents 邊界 %s 精確讀回且無小數點", cents => {
    const shown = displayMoneyInput(cents);
    expect(shown).not.toContain(".");
    expect(exactMoneyInput(shown)).toBe(cents);
    expect(BigInt(exactMoneyInput(shown)!)).toBe(BigInt(cents));
  });
  it("整元與舊非整元在原輸入框的顯示", () => {
    expect(displayMoneyInput(360000)).toBe("3600");
    expect(displayMoneyInput(10101)).toBe("101元1分");
    expect(displayMoneyInput(12345)).toBe("123元45分");
    expect(displayMoneyInput(null)).toBe("");
    expect(displayMoneyInput(undefined)).toBe("");
  });
  it.each([-1, 0.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])(
    "拒絕無效 cents %s，不四捨五入",
    cents => expect(() => displayMoneyInput(cents)).toThrow()
  );
});
