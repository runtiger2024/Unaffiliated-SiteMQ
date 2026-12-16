import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { AdminWorkSections } from "@/components/admin/AdminWorkspaces";
import {
  RATE_WORKS,
  canSelectRateWork,
  rateDraftChanged,
  remoteAreaFormValue,
} from "@/components/admin/workspace-28-state";
import { createAdminSavedDetectionGuard } from "./remoteDeliveryAdminAdapter";
import {
  applyRemoteAreaEdit,
  assertAddressRuleSaveSupported,
  buildRemoteAreaUpdate,
  createAddressRuleDrafts,
  initializeRemoteAreaEditor,
} from "./remoteAddressRulesAdmin";
import { importRemoteDeliveryDraft } from "./remoteDeliveryImport";
import {
  applySeaExpressPreset,
  buildAdminCategoryUpdate,
  buildAdminSeaExpressUpdate,
  initializeAdminSeaExpressRates,
} from "./seaExpressAdmin";

const spies = vi.hoisted(() => ({
  sea: vi.fn(),
  remote: vi.fn(),
  freight: vi.fn(),
  detect: vi.fn(),
  invalidate: vi.fn(),
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: { fallback: string }) => <>{fallback}</>,
}));
vi.mock("@/lib/trpc", () => ({
  trpc: {
    useUtils: () => ({
      calculator: {
        config: { invalidate: spies.invalidate },
        getRemoteAreaConfig: { invalidate: spies.invalidate },
      },
    }),
    calculator: {
      config: { useQuery: () => ({ data: { rates: {} }, isLoading: false }) },
      getRemoteAreaConfig: {
        useQuery: () => ({
          data: undefined,
          isLoading: false,
          isFetching: false,
          isSuccess: false,
          isError: false,
          dataUpdatedAt: 1,
          refetch: vi.fn(),
        }),
      },
      updateSeaFreightRates: {
        useMutation: () => ({ isPending: false, mutate: spies.freight }),
      },
      updateSeaExpressRates: {
        useMutation: () => ({ isPending: false, mutate: spies.sea }),
      },
      updateRemoteAreaConfig: {
        useMutation: () => ({ isPending: false, mutate: spies.remote }),
      },
      detectRemoteArea: { useMutation: () => ({ mutateAsync: spies.detect }) },
    },
  },
}));
import AdminRates, { RemoteAddressRuleEditor } from "./AdminRates";
import { SeaExpressAdminSettings } from "./SeaExpressAdminSettings";

const rule = {
  id: "r1",
  label: "核對道路",
  scopeType: "road" as const,
  county: "花蓮縣",
  district: "壽豐鄉",
  zipCodes: ["974"],
  matchTerms: ["中山路"],
  requiresConfirmation: true,
  note: "保留原來源",
};
const zone = {
  id: "zone1",
  label: "測試偏遠",
  fee: 2000,
  level: "remote_1" as const,
  zipCodes: [] as string[],
  areas: ["壽豐鄉"],
  addressRules: [rule],
};
const snapshot = () =>
  initializeRemoteAreaEditor({
    version: 2,
    zones: [zone],
    warnings: [],
    revision: "rev-1",
    addressRuleSupport: 1,
  });
const seaRates = () =>
  initializeAdminSeaExpressRates({ ratePerKg: 41, minimumCharge: 800 });

function flatten(node: React.ReactNode): React.ReactElement<any>[] {
  if (!React.isValidElement(node)) return [];
  const props = node.props as { children?: React.ReactNode };
  return [node, ...React.Children.toArray(props.children).flatMap(flatten)];
}

describe("單元28 費率工作區", () => {
  it("實際頁面只以品類為預設，工作選擇、地址測試與所有保存均不自動送出", () => {
    const html = renderToStaticMarkup(<AdminRates />);
    expect(html).toContain('aria-label="費率設定工作"');
    for (const work of RATE_WORKS)
      expect(html).toContain(`data-admin-work-panel="${work.id}"`);
    expect(html).toMatch(
      /<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="rules"/
    );
    expect(html).toContain('aria-label="搜尋品類"');
    expect(html).toContain('aria-label="搜尋偏遠地區"');
    expect(html).toContain("一次儲存全部品類、順序及計費規則");
    expect(html).toContain("驗證並預覽完整匯入");
    expect(html).toContain('aria-label="地區編輯內容"');
    expect(html).toContain("核對本地區草稿");
    expect(html).toContain("確認套用地區草稿（不儲存）");
    expect(html).toContain("此測試只讀伺服器目前已儲存設定");
    expect(html).toContain("data-admin-record");
    for (const call of [
      spies.sea,
      spies.remote,
      spies.freight,
      spies.detect,
      spies.invalidate,
    ])
      expect(call).not.toHaveBeenCalled();
  });

  it("React 工作區不同選項只改 hidden/inert，草稿輸入內容仍存在", () => {
    const sections = RATE_WORKS.map(work => ({
      ...work,
      content: (
        <input aria-label={work.label} defaultValue={`保留-${work.id}`} />
      ),
    }));
    const categories = renderToStaticMarkup(
      <AdminWorkSections active="categories" sections={sections} />
    );
    const sea = renderToStaticMarkup(
      <AdminWorkSections active="seaExpress" sections={sections} />
    );
    for (const work of RATE_WORKS) {
      expect(categories).toContain(`value="保留-${work.id}"`);
      expect(sea).toContain(`value="保留-${work.id}"`);
    }
    expect(sea).toMatch(
      /<section[^>]*hidden=""[^>]*inert=""[^>]*data-admin-work-panel="categories"/
    );
    expect(sea).toMatch(
      /<section(?![^>]*hidden)[^>]*data-admin-work-panel="seaExpress"/
    );
  });

  it("純閱讀草稿不提示變更，改欄位及排序可辨識，工作切換不能修改草稿", () => {
    const draft = { categories: { a: { weightRate: 22 } }, order: ["a", "b"] };
    const baseline = JSON.stringify(draft);
    expect(rateDraftChanged(draft, baseline)).toBe(false);
    expect(rateDraftChanged(draft, null)).toBe(false);
    expect(rateDraftChanged({ ...draft, order: ["b", "a"] }, baseline)).toBe(
      true
    );
    for (const work of RATE_WORKS)
      expect(canSelectRateWork(work.id, false)).toBe(true);
    expect(canSelectRateWork("unknown", false)).toBe(false);
    expect(canSelectRateWork("remote", true)).toBe(false);
    expect(JSON.stringify(draft)).toBe(baseline);
    expect(
      rateDraftChanged(
        remoteAreaFormValue("地區", 2000, "地名", "remote_1", "974", []),
        JSON.stringify(
          remoteAreaFormValue("地區", 0, "地名", "remote_1", "974", [])
        )
      )
    ).toBe(true);
  });

  it("海快真 React 保存列標示獨立範圍、草稿、錯誤與忙碌禁用，渲染不儲存", () => {
    const onSave = vi.fn();
    const html = renderToStaticMarkup(
      <SeaExpressAdminSettings
        rates={seaRates()}
        busy
        dirty
        loadError={null}
        saveError="版本待核對"
        onChange={vi.fn()}
        onSave={onSave}
        onReload={vi.fn()}
      />
    );
    expect(html).toContain("海快費率儲存中");
    expect(html).toContain("不變更品類覆寫、家具費率或歷史費用");
    expect(html).toContain("海快費率未儲存：版本待核對");
    expect(html).toContain('<fieldset disabled=""');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?儲存海快費率/);
    expect(onSave).not.toHaveBeenCalled();
  });

  it("詳細地址 React 欄位事件只更新選中草稿並保留人工確認與原來源", () => {
    const drafts = createAddressRuleDrafts([rule]);
    const changed = vi.fn();
    const tree = RemoteAddressRuleEditor({
      drafts,
      fee: 2000,
      disabled: false,
      supported: true,
      onChange: changed,
    });
    const labelInput = flatten(tree).find(
      node => node.props.id === "address-rule-0-label"
    );
    expect(labelInput).toBeDefined();
    labelInput!.props.onChange({ target: { value: "新的標籤" } });
    expect(changed).toHaveBeenCalledOnce();
    const next = changed.mock.calls[0][0];
    expect(next[0].rule).toMatchObject({ ...rule, label: "新的標籤" });
    expect(drafts[0].rule.label).toBe("核對道路");
    const html = renderToStaticMarkup(tree);
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('checked=""');
  });

  it("編輯地區一般欄位不清地址規則、ZIP 或人工確認", () => {
    const current = snapshot().items[0];
    const edited = applyRemoteAreaEdit(
      current,
      { ...current, name: "新名稱", fee: 2500 },
      [],
      false
    );
    expect(edited.addressRules).toEqual([rule]);
    const payload = buildRemoteAreaUpdate([edited], "rev-1", true);
    expect(payload.expectedRevision).toBe("rev-1");
    expect(payload.zones[0]).toMatchObject({
      label: "新名稱",
      fee: 2500,
      zipCodes: [],
      addressRules: [rule],
    });
  });

  it("未完整載入或伺服器未支援地址規則一律不能保存", () => {
    expect(() =>
      buildRemoteAreaUpdate(snapshot().items, "rev-1", false)
    ).toThrow("尚未成功載入");
    expect(() =>
      assertAddressRuleSaveSupported(snapshot().items, {
        ...snapshot(),
        addressRuleSupport: undefined,
      })
    ).toThrow("尚未支援");
    expect(() =>
      assertAddressRuleSaveSupported([], {
        ...snapshot(),
        addressRuleSupport: undefined,
      })
    ).toThrow("尚未支援");
  });

  it("完整匯入仍保留 CAS、規則確認與全部群組，驗證不改目前草稿", () => {
    const current = snapshot();
    const text = JSON.stringify({
      zones: [
        zone,
        { ...zone, id: "zone2", label: "第二群組", addressRules: [] },
      ],
      expectedRevision: "rev-1",
      acknowledgeAddressRules: true,
    });
    const preview = importRemoteDeliveryDraft(text, current);
    expect(preview.items).toHaveLength(2);
    expect(preview.revision).toBe("rev-1");
    expect(preview.items[0].addressRules).toEqual([rule]);
    expect(current.items).toHaveLength(1);
    expect(() =>
      importRemoteDeliveryDraft(text.replace("rev-1", "old-rev"), current)
    ).toThrow("版本不同");
    expect(() =>
      importRemoteDeliveryDraft(
        text.replace(
          '"acknowledgeAddressRules":true',
          '"acknowledgeAddressRules":false'
        ),
        current
      )
    ).toThrow("明確確認");
  });

  it("保存或重新載入後，晚到的已儲存地址判別結果不得回填", () => {
    const guard = createAdminSavedDetectionGuard();
    const first = guard.begin();
    guard.invalidate();
    expect(guard.isCurrent(first)).toBe(false);
    const second = guard.begin();
    expect(guard.isCurrent(second)).toBe(true);
    expect(guard.isCurrent(first)).toBe(false);
    guard.invalidate();
    expect(guard.isCurrent(second)).toBe(false);
  });

  it("海快既定 preset 不改單價、低消與材數除數，品類修改仍保留模式與例外", () => {
    const original = {
      ...seaRates(),
      caiVolumeDivisor: 29000,
      ratePerKg: 41,
      minimumCharge: 800,
    };
    const preset = applySeaExpressPreset(original);
    expect(preset.ratePerKg).toBe(41);
    expect(preset.minimumCharge).toBe(800);
    expect(preset.caiVolumeDivisor).toBe(29000);
    expect(() => buildAdminSeaExpressUpdate(null)).toThrow("尚未載入");
    const existing = {
      name: "原品類",
      description: "原文",
      weightRate: 41,
      volumeRate: 100,
      color: "red",
      pricingMode: "sea_express" as const,
      seaExpress: { maxPackedWeight: 28 },
    };
    const edited = buildAdminCategoryUpdate(
      {
        key: "a",
        name: "新名稱",
        description: "原文",
        weightRate: 41,
        volumeRate: 100,
        color: "blue",
      },
      existing
    );
    expect(edited.pricingMode).toBe("sea_express");
    expect(edited.seaExpress).toEqual({ maxPackedWeight: 28 });
  });

  it("本單元改動的 TSX 與專屬函式均可解析", () => {
    for (const file of [
      "client/src/pages/admin/AdminRates.tsx",
      "client/src/pages/admin/SeaExpressAdminSettings.tsx",
      "client/src/components/admin/workspace-28-state.ts",
    ]) {
      const result = ts.transpileModule(readFileSync(file, "utf8"), {
        fileName: file,
        compilerOptions: {
          jsx: ts.JsxEmit.ReactJSX,
          target: ts.ScriptTarget.ES2022,
        },
        reportDiagnostics: true,
      });
      expect(result.diagnostics).toEqual([]);
    }
  });
});
