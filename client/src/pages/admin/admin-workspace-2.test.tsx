import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import {
  PackageRecordSections,
  PackageIntakeSections,
} from "@/components/admin/workspace-2-sections";
import { AdminRecordShell } from "@/components/admin/AdminWorkspaces";
import {
  packageAttemptBlocksLeave,
  packageDraftChanged,
  packageIntakeDirty,
  packageWorkspaceSafety,
} from "@/components/admin/workspace-2-package";

const root = path.resolve(import.meta.dirname, "../../../..");
const sourceRoot = "/home/ubuntu/reports/help-content-20261216-2100/web";
const filenames = [
  "client/src/pages/admin/AdminPackages.tsx",
  ...[
    "ActiveClaimEditPanel",
    "PendingInformationPanel",
    "ClaimActionPanel",
  ].map(name => `client/src/pages/admin/v402WA/${name}.tsx`),
];
const source = (relative: string, base = root) =>
  readFileSync(path.join(base, relative), "utf8");
const parse = (relative: string, base = root) =>
  ts.createSourceFile(
    relative,
    source(relative, base),
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX
  );
const visit = (node: ts.Node, predicate: (node: ts.Node) => void) => {
  predicate(node);
  ts.forEachChild(node, child => visit(child, predicate));
};
const namedBody = (file: ts.SourceFile, name: string) => {
  let found: ts.Node | undefined;
  visit(file, node => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(file) === name &&
      node.initializer &&
      (ts.isArrowFunction(node.initializer) ||
        ts.isFunctionExpression(node.initializer))
    )
      found = node.initializer.body;
  });
  if (!found) throw new Error(`Missing actual handler ${name}`);
  const canonical = (node: ts.Node): unknown => {
    if (ts.isParenthesizedExpression(node)) return canonical(node.expression);
    const children: unknown[] = [];
    ts.forEachChild(node, child => {
      children.push(canonical(child));
    });
    return {
      kind: node.kind,
      text:
        ts.isIdentifier(node) ||
        ts.isStringLiteral(node) ||
        ts.isNumericLiteral(node) ||
        ts.isNoSubstitutionTemplateLiteral(node)
          ? node.text
          : undefined,
      children,
    };
  };
  return JSON.stringify(canonical(found));
};
const panelAttributes = (html: string, id: string) => {
  const tag = html.match(
    new RegExp(`<section[^>]*data-admin-work-panel="${id}"[^>]*>`)
  );
  if (!tag) throw new Error(`Missing rendered panel ${id}`);
  return tag[0];
};

describe("包裹管理專屬工作區", () => {
  it.each(["data", "edit", "boxes", "photos", "claim", "history", "exception"])(
    "實際React工作選擇 %s 只顯示一種內容，其他草稿及結果仍掛載且不可互動",
    active => {
      const selected = vi.fn(),
        write = vi.fn();
      const html = renderToStaticMarkup(
        <PackageRecordSections
          active={active}
          onSelect={selected}
          data={<p>原包裹資料 #2001</p>}
          edit={<input defaultValue="尚未儲存商品草稿" />}
          boxes={<input defaultValue="分箱草稿重量 8" />}
          photos={
            <img src="https://synthetic.invalid/warehouse.jpg" alt="入庫照片" />
          }
          claim={
            <>
              <p>認領結果待確認</p>
              <button onClick={write}>最後確認認領操作</button>
            </>
          }
          history={<p>原認領通知歷史</p>}
          exception={<p>原倉異常處理</p>}
        />
      );
      expect(html).toContain("尚未儲存商品草稿");
      expect(html).toContain("分箱草稿重量 8");
      expect(html).toContain("認領結果待確認");
      for (const id of [
        "data",
        "edit",
        "boxes",
        "photos",
        "claim",
        "history",
        "exception",
      ]) {
        const attributes = panelAttributes(html, id);
        expect(attributes.includes('hidden=""')).toBe(id !== active);
        expect(attributes.includes('inert=""')).toBe(id !== active);
      }
      expect(selected).not.toHaveBeenCalled();
      expect(write).not.toHaveBeenCalled();
    }
  );
  it("新增入庫實際React分開會員預報、分箱與照片，原輸入仍在同一樹中", () => {
    const write = vi.fn();
    const html = renderToStaticMarkup(
      <PackageIntakeSections
        member={<input defaultValue="RPTEST 原預報" />}
        boxes={<input defaultValue="每箱重量 8" />}
        photos={<button onClick={write}>入庫照片草稿</button>}
      />
    );
    expect(panelAttributes(html, "member")).not.toContain('hidden=""');
    expect(panelAttributes(html, "boxes")).toContain('hidden=""');
    expect(panelAttributes(html, "photos")).toContain('inert=""');
    expect(html).toContain("每箱重量 8");
    expect(write).not.toHaveBeenCalled();
  });
  it("案件整頁保留具名返回及摘要，結果待確認不提供可用返回", () => {
    const back = vi.fn();
    const html = renderToStaticMarkup(
      <AdminRecordShell
        title="包裹 #2001"
        summary="RPTEST · 已入庫"
        onBack={back}
        blocked
      >
        <p>原操作紀錄</p>
      </AdminRecordShell>
    );
    expect(html).toContain("data-admin-record");
    expect(html).toContain("RPTEST · 已入庫");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>返回清單<\/button>/);
    expect(html).toContain("請先核對原紀錄");
    expect(back).not.toHaveBeenCalled();
  });
  it("純閱讀或原資料沒有變更不增加未儲存提醒，照片與欄位變更才標記草稿", () => {
    const row = {
      trackingNumber: "SYNTHETIC",
      quantity: 1,
      note: null,
      status: "RECEIVED",
      warehouseImages: ["photo"],
    };
    const draft = {
      trackingNumber: "SYNTHETIC",
      quantity: "1",
      note: "",
      status: "RECEIVED",
    };
    expect(packageDraftChanged(null, draft, [])).toBe(false);
    expect(packageDraftChanged(row, draft, ["photo"])).toBe(false);
    expect(
      packageDraftChanged(row, { ...draft, note: "未保存" }, ["photo"])
    ).toBe(true);
    expect(packageDraftChanged(row, draft, ["new-photo"])).toBe(true);
  });
  it("新增原預設不算草稿；會員、商品、照片或分箱的任何變更會保留离開提示", () => {
    const form = {
      userId: "",
      trackingNumber: "",
      productName: "",
      quantity: "1",
      status: "RECEIVED",
      billingCategory: "general",
    };
    const boxes = [
      {
        length: "",
        width: "",
        height: "",
        weight: "",
        type: "general",
        qty: "1",
      },
    ];
    expect(packageIntakeDirty(form, boxes, [], "")).toBe(false);
    expect(packageIntakeDirty(form, boxes, [], "RPTEST")).toBe(true);
    expect(
      packageIntakeDirty({ ...form, productName: "桌子" }, boxes, [], "")
    ).toBe(true);
    expect(
      packageIntakeDirty(form, [{ ...boxes[0], weight: "8" }], [], "")
    ).toBe(true);
    expect(packageIntakeDirty(form, boxes, ["photo"], "")).toBe(true);
  });
  it.each(["submitting", "checking", "unknown"])(
    "原操作 %s 阻擋離開，不清除原收據或重送",
    state => {
      expect(packageAttemptBlocksLeave(state)).toBe(true);
      expect(
        packageWorkspaceSafety([
          { dirty: false, blocked: false },
          { dirty: true, blocked: packageAttemptBlocksLeave(state) },
        ])
      ).toEqual({ dirty: true, blocked: true });
    }
  );
  it.each([undefined, "not_sent", "succeeded", "rejected"])(
    "未送出或已知結果 %s 不冒充未知結果",
    state => {
      expect(packageAttemptBlocksLeave(state)).toBe(false);
    }
  );
});

describe("包裹單元原處理契約保全", () => {
  it.each(filenames)("%s 解析無TSX語法錯誤且原UiText IDs全部保留", relative => {
    expect(
      (parse(relative) as ts.SourceFile & { parseDiagnostics: unknown[] })
        .parseDiagnostics
    ).toEqual([]);
    const ids = (value: string) =>
      [...value.matchAll(/<UiText\s+id=["']([^"']+)["']/g)].map(
        match => match[1]
      );
    expect(ids(source(relative))).toEqual(
      expect.arrayContaining(ids(source(relative, sourceRoot)))
    );
  });
  it.each([
    "submitIntake",
    "searchUserByMemberNo",
    "selectSuggestion",
    "lookupForecastedPackage",
    "scheduleForecast",
    "runBoxOperation",
    "handleAddBox",
    "handleSaveEdit",
    "readLatest",
  ])("原 %s handler/payload/CAS/倉庫/session/未知結果守衛未改", name => {
    const file = filenames[0];
    expect(namedBody(parse(file), name)).toBe(
      namedBody(parse(file, sourceRoot), name)
    );
  });
  it.each([filenames[1], filenames[2], filenames[3]])(
    "%s 原預览/確認/提交/原收據查詢 handler 未改",
    file => {
      for (const name of ["prepare", "submit", "confirm", "back"])
        expect(namedBody(parse(file), name)).toBe(
          namedBody(parse(file, sourceRoot), name)
        );
    }
  );
  it("長新增、詳情、編輯與分箱不再經Dialog；短批次確認保持原Dialog", () => {
    const text = source(filenames[0]).replace(/\s+/g, " ");
    expect(text).toContain("{createOpen && ( <AdminRecordShell");
    expect(text).toContain(
      "{viewItem && editItem && boxPkg && ( <AdminRecordShell"
    );
    expect(text).not.toMatch(
      /<Dialog open=\{(?:createOpen|!!viewItem|!!editItem|!!boxPkg)\}/
    );
    expect(text).toContain("<Dialog open={batchStatusOpen}");
    expect(text).toContain("<Dialog open={batchDeleteOpen}");
    expect(text).toContain('openRecord(pkg, "boxes")');
    expect(text).toContain('openRecord(pkg, "edit")');
    expect(text).toContain(
      "const pkg = await utils.admin.packages.getById.fetch( { id: candidate.id }, { staleTime: 0, retry: false } )"
    );
    expect(text).toContain(
      "selectedIds.size > 0 && !listRead.failureKind && !listRead.pending"
    );
    expect(text).toContain("const active = rows.filter(isActiveClaim)");
    expect(text).toContain(
      "const legal = rows.filter(row => !isActiveClaim(row))"
    );
  });
});
