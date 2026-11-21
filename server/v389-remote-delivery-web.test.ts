import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { REMOTE_DELIVERY_DISCLAIMER, type RemoteDeliveryConfig } from "../shared/remoteDeliveryConfig";
import { createBoundRequestGuard, publicRemoteOptions, readPublicRemoteConfig, resolveDeliveryDecision, usableAddressCallback } from "../client/src/lib/remoteDeliveryUi";
import { RemoteDeliveryControls, RemoteDeliveryNotice } from "../client/src/components/RemoteDeliveryControls";
import { RemoteAreaBadge } from "../client/src/components/RemoteAreaBadge";

const mocks = vi.hoisted(() => ({
  config: undefined as unknown,
  loading: false,
  calculate: vi.fn(),
  pdfText: vi.fn(),
  pdfSave: vi.fn(),
  qr: vi.fn(),
}));
vi.mock("@/lib/trpc", () => ({ trpc: { calculator: {
  config: { useQuery: () => ({ data: mocks.config, isLoading: mocks.loading }) },
  calculateSea: { useMutation: () => ({ mutateAsync: mocks.calculate, isPending: false }) },
} } }));
vi.mock("@/contexts/LanguageContext", () => ({ useLanguage: () => ({ t: (value: string) => value }) }));
vi.mock("wouter", () => ({ useLocation: () => ["/quote", vi.fn()] }));
vi.mock("@/components/SEOHead", () => ({ default: () => null }));
vi.mock("qrcode", () => ({ default: { toDataURL: mocks.qr } }));
vi.mock("jspdf", () => ({ default: class {
  constructor() {
    return new Proxy({}, { get(_target, property) {
      if (property === "text") return mocks.pdfText;
      if (property === "save") return mocks.pdfSave;
      if (property === "splitTextToSize") return (value: string) => [value];
      return () => undefined;
    } });
  }
} }));
import Quote from "../client/src/pages/Quote";
import { generateQuotePdf } from "../client/src/lib/generateQuotePdf";

function config(): RemoteDeliveryConfig {
  return { version: 2, warnings: [], zones: [
    { id: "竹南群組", label: "竹南／貢寮", level: "remote_1", fee: 2000, zipCodes: ["350", "228"], areas: ["竹南鎮", "貢寮區"] },
    { id: "同價特殊群組", label: "陽明山／梨山", level: "remote_2", fee: 2000, zipCodes: [], areas: ["陽明山", "梨山"] },
    { id: "花蓮", label: "花蓮全區", level: "remote_2", fee: 4500, zipCodes: [], areas: ["花蓮全區"] },
  ] };
}
const matched = (fee = 2000) => ({ isRemote: fee > 0, level: fee ? "remote_1" as const : "normal" as const, fee, label: "自動地區", confidence: "high" as const, matchMethod: "zipcode", resolutionStatus: "matched", requiresConfirmation: false });
const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("React", React);
  mocks.config = undefined;
  mocks.loading = false;
  mocks.qr.mockResolvedValue(null);
});
afterEach(() => { vi.unstubAllGlobals(); });

describe("V389 canonical public selection and unknown safety", () => {
  it("preserves distinct same-price names and manual-only paid groups with stable unique IDs", () => {
    const options = publicRemoteOptions(readPublicRemoteConfig({ remoteDeliveryConfig: config(), remoteAreas: { "1": ["忽略舊清單"] } }));
    expect(options).toHaveLength(6);
    expect(new Set(options.map(option => option.id)).size).toBe(options.length);
    expect(options.find(option => option.areaName === "梨山")).toMatchObject({ fee: 2000, zoneId: "同價特殊群組" });
    expect(options.find(option => option.areaName === "花蓮全區")).toMatchObject({ fee: 4500 });
    expect(options.some(option => option.areaName === "忽略舊清單")).toBe(false);
    expect(publicRemoteOptions(config()).map(option => option.id)).toEqual(publicRemoteOptions(config()).map(option => option.id));
  });

  it("uses core compatibility read for old API only, keeping prices and names without inferring ZIPs", () => {
    const fallback = readPublicRemoteConfig({ remoteAreas: { "2000": ["竹南鎮", "貢寮區"], "4500": ["花蓮全區"] } });
    expect(publicRemoteOptions(fallback).map(option => option.areaName)).toEqual(["一般地區（自行確認）", "竹南鎮", "貢寮區", "花蓮全區"]);
    expect(fallback?.zones.every(zone => zone.zipCodes.length === 0)).toBe(true);
    expect(publicRemoteOptions(readPublicRemoteConfig(undefined))).toEqual([]);
    expect(publicRemoteOptions(readPublicRemoteConfig({}))).toEqual([]);
    expect(publicRemoteOptions(readPublicRemoteConfig({ remoteAreas: {} }))).toEqual([]);
    expect(readPublicRemoteConfig({ remoteDeliveryConfig: {}, remoteAreas: { "2000": ["竹南鎮"] } })).toBeNull();
    expect(readPublicRemoteConfig({ remoteAreas: "bad JSON" })).toBeNull();
    expect(readPublicRemoteConfig({ remoteDeliveryConfig: { ...config(), revision: "current-revision" } })).toHaveProperty("revision", "current-revision");
  });

  it("manual positive and explicit zero selections win even over late automatic responses; restore uses auto", () => {
    const options = publicRemoteOptions(config());
    const manual = options.find(option => option.areaName === "花蓮全區")!;
    expect(resolveDeliveryDecision(options, manual.id, matched(0))).toMatchObject({ source: "manual", fee: 4500, optionId: manual.id });
    expect(resolveDeliveryDecision(options, "normal", matched(2000))).toMatchObject({ source: "manual", fee: 0, optionId: "normal" });
    expect(resolveDeliveryDecision(options, null, matched(2000))).toMatchObject({ source: "automatic", fee: 2000 });
    expect(resolveDeliveryDecision(options, "normal", null)).toMatchObject({ source: "manual", fee: 0 });
    expect(resolveDeliveryDecision(options, "deleted-option", matched())).toMatchObject({ status: "unknown", fee: null });
  });

  it.each([null, undefined, { fee: 0, matchMethod: "none", confidence: "low" },
    { fee: 0, matchMethod: "fuzzy", confidence: "low" },
    { ...matched(0), resolutionStatus: "unresolved" },
    { ...matched(0), resolutionStatus: "ambiguous" },
    { ...matched(0), resolutionStatus: "conflict" },
    { ...matched(0), resolutionStatus: "config_gap" },
    { ...matched(0), requiresConfirmation: true },
    { ...matched(0), fee: NaN }, { ...matched(0), fee: -1 },
  ])("does not turn unusable detection %j into fee:0", result => {
    expect(resolveDeliveryDecision(publicRemoteOptions(config()), null, result)).toMatchObject({ status: "unknown", fee: null });
  });

  it("loading config is unknown even with a seemingly matched automatic zero response", () => {
    expect(resolveDeliveryDecision([], null, matched(0))).toMatchObject({ status: "unknown", fee: null });
    expect(resolveDeliveryDecision(publicRemoteOptions(config()), null, { fee: 0, label: "一般", matchMethod: "address_parse", confidence: "medium" })).toMatchObject({ status: "ready", fee: 0 });
  });

  it("address callbacks return null for unknown/loading/error rather than passing a misleading legacy fee:0", () => {
    for (const result of [null, { fee: 0, matchMethod: "none", confidence: "low" }, { ...matched(0), resolutionStatus: "config_gap" }, { ...matched(0), fee: NaN }, { ...matched(0), fee: -1 }]) {
      expect(usableAddressCallback(result)).toBeNull();
    }
    const confirmed = matched(0);
    expect(usableAddressCallback(confirmed)).toBe(confirmed);
  });
});

describe("V389 production request guard behavior", () => {
  it("binds responses to both sequence and address, including A→B→A", () => {
    const guard = createBoundRequestGuard("A");
    const a1 = guard.begin("A");
    guard.bind("B");
    expect(guard.isCurrent(a1)).toBe(false);
    const b = guard.begin("B");
    const a2 = guard.begin("A");
    expect(guard.isCurrent(a1)).toBe(false);
    expect(guard.isCurrent(b)).toBe(false);
    expect(guard.isCurrent(a2)).toBe(true);
    guard.bind("");
    expect(guard.isCurrent(a2)).toBe(false);
  });

  it("ignores late success, error and finally while retaining the newer request state", async () => {
    const guard = createBoundRequestGuard();
    const a = deferred<number>();
    const b = deferred<number>();
    let result: number | null = null;
    let error = false;
    let loading = false;
    const run = async (address: string, promise: Promise<number>) => {
      const token = guard.begin(address);
      result = null; error = false; loading = true;
      try { const value = await promise; if (guard.isCurrent(token)) result = value; }
      catch { if (guard.isCurrent(token)) error = true; }
      finally { if (guard.isCurrent(token)) loading = false; }
    };
    const old = run("A", a.promise);
    const current = run("B", b.promise);
    a.reject(new Error("old network error"));
    await old;
    expect({ result, error, loading }).toEqual({ result: null, error: false, loading: true });
    b.resolve(4500);
    await current;
    expect({ result, error, loading }).toEqual({ result: 4500, error: false, loading: false });
    const late = guard.begin("B");
    guard.invalidate(); // same production cleanup path on unmount/address edit
    expect(guard.isCurrent(late)).toBe(false);
  });

  it("rejects stale quotes after same-price region edits, item/mode edits, config refresh or new calculate", () => {
    const guard = createBoundRequestGuard();
    const first = guard.begin(JSON.stringify({ itemWeight: 10, mode: "sea", optionId: "竹南", fee: 2000 }));
    guard.bind(JSON.stringify({ itemWeight: 10, mode: "sea", optionId: "貢寮", fee: 2000 }));
    expect(guard.isCurrent(first)).toBe(false);
    for (const binding of ["edited-item", "sea_express", "new-config-revision"]) {
      const old = guard.begin("previous-form");
      guard.bind(binding);
      expect(guard.isCurrent(old)).toBe(false);
    }
    const older = guard.begin("same-form");
    const newest = guard.begin("same-form");
    expect(guard.isCurrent(older)).toBe(false);
    expect(guard.isCurrent(newest)).toBe(true);
  });
});

describe("V389 SSR public controls and quote", () => {
  it("shows notice in selection and explicit zero state, with labelled controls and restore auto", () => {
    const options = publicRemoteOptions(config());
    const html = renderToStaticMarkup(createElement(RemoteDeliveryControls, {
      id: "test-region", options, manualId: "normal", onManualChange: vi.fn(), onRestoreAuto: vi.fn(),
      decision: resolveDeliveryDecision(options, "normal", matched()),
    }));
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expect(html).not.toContain("<details");
    expect(html).toContain('for="test-region"');
    expect(html).toContain('id="test-region"');
    expect(html).toContain("恢復自動判別");
    expect(html).toContain("採用手動選擇");
    expect(html).toContain("NT$0/方起");
    expect(renderToStaticMarkup(createElement(RemoteDeliveryNotice))).toContain(REMOTE_DELIVERY_DISCLAIMER);
  });

  it.each(["unresolved", "ambiguous", "conflict", "config_gap"])("badge %s never claims normal/free and visibly asks confirmation", resolutionStatus => {
    const html = renderToStaticMarkup(createElement(RemoteAreaBadge, { ...matched(0), label: "一般地區", resolutionStatus, compact: true }));
    expect(html).toContain("派送費尚未確認");
    expect(html).not.toContain("一般地區");
    expect(html).not.toContain("NT0");
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
  });

  it("quote with unavailable config cannot calculate or show fake zero quote", () => {
    const html = renderToStaticMarkup(createElement(Quote));
    expect(html).toContain(REMOTE_DELIVERY_DISCLAIMER);
    expect(html).toContain("待重新試算");
    expect(html).toContain("地區設定無法載入");
    const button = html.match(/<button\b[^>]*>[\s\S]*?<\/button>/g)?.find(value => value.includes("開始計算"));
    expect(button).toContain("disabled");
    expect(mocks.calculate).not.toHaveBeenCalled();
  });
});

describe("V389 real PDF routine", () => {
  beforeEach(() => {
    vi.stubGlobal("window", { location: { origin: "https://example.test" } });
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      if (String(url).includes("noto-sans")) return { arrayBuffer: async () => new ArrayBuffer(0) };
      throw new Error("test does not download images");
    }));
  });

  it("keeps concise estimate notice and original server total without duplicate appendix", async () => {
    await generateQuotePdf({ result: { allItemsData: [], finalTotal: 1234, initialSeaFreightCost: 1234, finalSeaFreightCost: 1234, remoteFee: 0 }, rules: {}, quoteId: 389 });
    const content = mocks.pdfText.mock.calls.flatMap(call => Array.isArray(call[0]) ? call[0] : [call[0]]).join('\n');
    expect(content).toContain('僅供預估，正式費用依實際核對結果。');
    expect(content).not.toContain('附加費核對');
    expect(content).toContain('預估合計：NT$ 1,234');
    expect(mocks.pdfSave).toHaveBeenCalledWith("小跑豬報價單_389.pdf");
  });

  it("does not save an old quote when conditions change during async PDF asset load", async () => {
    const qr = deferred<string | null>();
    mocks.qr.mockReturnValueOnce(qr.promise);
    let current = true;
    const pending = generateQuotePdf({ result: { allItemsData: [], finalTotal: 1234 }, rules: {}, isCurrent: () => current });
    await vi.waitFor(() => expect(mocks.qr).toHaveBeenCalled());
    current = false;
    qr.resolve(null);
    await pending;
    expect(mocks.pdfSave).not.toHaveBeenCalled();
  });
});
