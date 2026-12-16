import { describe, it, expect, vi, beforeEach } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import fs from "node:fs";
import ts from "typescript";
import {
  UserRecordWorkspace,
  userDraftFromRecord,
  userDraftIsDirty,
  userUpdatePayload,
  warehouseAccountValidity,
  type UserWork,
} from "@/components/admin/workspace-13-user-record";

const fixtures = vi.hoisted(() => ({
  list: {
    data: {
      data: [
        {
          id: 71,
          name: "測試會員",
          email: "member@example.test",
          memberNo: "RP0071",
          role: "user",
          level: "NORMAL",
          isActive: true,
          createdAt: new Date("2026-01-01"),
        },
      ],
      total: 41,
    },
    isLoading: false,
    isError: false,
    error: null as null | { message: string },
    refetch: vi.fn(),
  },
  writer: vi.fn(),
}));
vi.mock("@/components/AdminDashboardLayout", () => ({
  default: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
}));
vi.mock("@/components/UiText", () => ({
  UiText: ({ fallback }: { fallback: string }) => <>{fallback}</>,
}));
vi.mock("@/components/StatusBadge", () => ({
  PaginationBar: ({
    page,
    total,
    limit,
  }: {
    page: number;
    total: number;
    limit: number;
  }) => (
    <p>
      頁次 {page}，共 {total} 筆，每頁 {limit} 筆
    </p>
  ),
}));
vi.mock("@/_core/hooks/useAuth", () => ({
  useAuth: () => ({ user: { id: 1, role: "admin" }, loading: false }),
}));
vi.mock("./v402WA/core", () => ({
  useWASession: () => ({ accountId: 1, epoch: 0 }),
  useWACurrent: () => () => true,
  safeOperationError: () => "結果待確認",
}));
vi.mock("@/lib/trpc", () => {
  const query = (data: unknown) => ({
    useQuery: () => ({
      data,
      isError: false,
      isLoading: false,
      isFetching: false,
      refetch: vi.fn(),
    }),
  });
  const mutation = {
    useMutation: () => ({
      isPending: false,
      error: null,
      mutate: fixtures.writer,
      mutateAsync: fixtures.writer,
    }),
  };
  return {
    trpc: {
      useUtils: () => ({
        admin: {
          users: {
            list: { invalidate: vi.fn() },
            exportData: { fetch: vi.fn() },
            getByMemberNo: { fetch: vi.fn() },
          },
        },
        auth: { me: { setData: vi.fn(), cancel: vi.fn() } },
      }),
      admin: {
        users: {
          list: { useQuery: () => fixtures.list },
          update: mutation,
          delete: mutation,
          regenerateMemberNo: mutation,
          mergeAccounts: mutation,
          resetPassword: mutation,
          provisionWarehouseAccount: mutation,
          searchByKeyword: query([]),
        },
      },
      memberLevels: {
        adminList: query([
          {
            code: "NORMAL",
            name: "一般會員",
            color: "#6B7280",
            isActive: true,
          },
        ]),
        setUserLevel: mutation,
        evaluateUser: mutation,
      },
      impersonate: { start: mutation },
      adminRoles: {
        myPermissions: query(["super_admin"]),
        warehouseScopeOptions: query([]),
        list: query([]),
        getUserRoles: query([]),
        getUserPermissions: query([]),
        assign: mutation,
        remove: mutation,
      },
    },
  };
});
import AdminUsers from "./AdminUsers";
import { RoleAssignmentContent } from "./RoleAssignmentPanel";

function renderRecord(active: UserWork, blocked = false) {
  return renderToStaticMarkup(
    <UserRecordWorkspace
      title="RP0071 · 測試會員"
      summary="已啟用"
      active={active}
      onSelect={fixtures.writer}
      onBack={fixtures.writer}
      dirty={false}
      blocked={blocked}
      basic={<input name="member-name" defaultValue="未儲存姓名" />}
      level={<p>目前會員權益</p>}
      roles={<p>角色原結果</p>}
      actions={<button>儲存會員資料與身份</button>}
    />
  );
}
const scopes = [
  { id: 3, isActive: true },
  { id: 4, isActive: false },
];
const validWarehouse = {
  account: " Worker_71 ",
  mode: "new" as const,
  memberNo: "",
  selected: null,
  ids: [3],
  scopes,
  loading: false,
  error: false,
};

beforeEach(() => {
  fixtures.writer.mockClear();
  fixtures.list.isError = false;
  fixtures.list.error = null;
});
describe("用戶管理整頁工作與原資料契約", () => {
  it.each<UserWork>(["basic", "level", "roles"])(
    "%s 僅選中內容可見，未選內容仍掛載並 inert",
    active => {
      const html = renderRecord(active);
      for (const id of ["basic", "level", "roles"]) {
        const section = html.match(
          new RegExp(`<section[^>]*data-admin-work-panel="${id}"[^>]*>`)
        )?.[0];
        expect(section).toBeTruthy();
        expect(section?.includes('hidden=""')).toBe(id !== active);
        expect(section?.includes('inert=""')).toBe(id !== active);
      }
      expect(html).toContain('value="未儲存姓名"');
      expect(html).toContain("角色原結果");
      expect(html).toContain("返回會員清單");
      expect(html).not.toContain('role="dialog"');
      expect(fixtures.writer).not.toHaveBeenCalled();
    }
  );
  it("原角色結果未確認時返回被阻擋，仍保留角色內容", () => {
    const html = renderRecord("roles", true);
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>返回會員清單/);
    expect(html).toContain("請先核對原紀錄");
    expect(html).toContain("角色原結果");
  });
  it("純閱讀不算 dirty，各個草稿欄位的改動都可辨識", () => {
    const record = {
      name: "會員",
      phone: "0912000000",
      role: "user",
      level: "NORMAL",
      isActive: true,
    };
    const draft = userDraftFromRecord(record);
    expect(userDraftIsDirty(record, draft)).toBe(false);
    for (const change of [
      { name: "新姓名" },
      { phone: "" },
      { role: "admin" },
      { level: "VIP" },
      { isActive: false },
    ])
      expect(userDraftIsDirty(record, { ...draft, ...change })).toBe(true);
    expect(userDraftIsDirty(null, draft)).toBe(false);
  });
  it("會員更新精確保留原 payload，未變更身份不新增授權", () => {
    const record = { id: 71, role: "user" };
    const draft = userDraftFromRecord({
      name: "",
      phone: "",
      role: "user",
      level: "VIP",
      isActive: false,
    });
    expect(userUpdatePayload(record, draft)).toEqual({
      id: 71,
      name: undefined,
      phone: undefined,
      role: undefined,
      level: "VIP",
      isActive: false,
    });
    expect(userUpdatePayload(record, { ...draft, role: "admin" }).role).toBe(
      "admin"
    );
    expect(Object.keys(userUpdatePayload(record, draft))).toEqual([
      "id",
      "name",
      "phone",
      "role",
      "level",
      "isActive",
    ]);
  });
  it("真 React 會員清單保留搜尋、LINE 篩選、20 筆頁次與可見動作名稱，初次顯示不 mutation", () => {
    const html = renderToStaticMarkup(<AdminUsers />);
    for (const label of [
      "搜尋用戶",
      "LINE 綁定狀態",
      "查看／編輯會員",
      "模擬會員登入",
      "重設隨機臨時密碼",
      "刪除帳號",
      "溢繳來源核對",
      "新增／沿用倉庫帳號",
      "帳號合併",
      "每頁 20 筆",
    ])
      expect(html).toContain(label);
    expect(html).toContain("RP0071");
    expect(html).not.toContain("data-admin-record");
    expect(fixtures.writer).not.toHaveBeenCalled();
  });
  it("查詢失敗顯示錯誤，不把失敗當空會員清單", () => {
    fixtures.list.isError = true;
    fixtures.list.error = { message: "合成查詢失敗" };
    const html = renderToStaticMarkup(<AdminUsers />);
    expect(html).toContain("無法載入會員列表");
    expect(html).toContain("合成查詢失敗");
    expect(html).not.toContain("暫無用戶");
  });
  it("原角色指派真 React 呈現保留有效權限說明與唯一角色定義入口", () => {
    const html = renderToStaticMarkup(<RoleAssignmentContent userId={71} />);
    expect(html).toContain("目前有效權限");
    expect(html).toContain('href="/admin/roles"');
    expect(fixtures.writer).not.toHaveBeenCalled();
  });
});
describe("倉庫帳號原驗證與模式隔離", () => {
  it("帳號標準化與啟用倉驗證沿原規則", () => {
    expect(warehouseAccountValidity(validWarehouse)).toEqual({
      normalizedAccount: "worker_71",
      validAccount: true,
      validScope: true,
      validIdentity: true,
    });
    for (const ids of [[], [4], [999], Array(51).fill(3)])
      expect(
        warehouseAccountValidity({ ...validWarehouse, ids }).validScope
      ).toBe(false);
    expect(
      warehouseAccountValidity({ ...validWarehouse, error: true }).validScope
    ).toBe(false);
    expect(
      warehouseAccountValidity({ ...validWarehouse, loading: true }).validScope
    ).toBe(false);
    expect(
      warehouseAccountValidity({ ...validWarehouse, account: "12 invalid" })
        .validAccount
    ).toBe(false);
  });
  it("沿用必須核對同一 RP 會員，不能在核對缺失時當新建", () => {
    const reuse = {
      ...validWarehouse,
      mode: "reuse" as const,
      memberNo: " rp0071 ",
    };
    expect(warehouseAccountValidity(reuse).validIdentity).toBe(false);
    expect(
      warehouseAccountValidity({
        ...reuse,
        selected: { id: 71, memberNo: "RP0071" },
      }).validIdentity
    ).toBe(true);
    expect(
      warehouseAccountValidity({
        ...reuse,
        selected: { id: 72, memberNo: "RP0072" },
      }).validIdentity
    ).toBe(false);
  });
  it("三個 owner 檔案與專屬元件 TSX 語法有效", () => {
    for (const file of [
      "client/src/pages/admin/AdminUsers.tsx",
      "client/src/pages/admin/RoleAssignmentPanel.tsx",
      "client/src/components/WarehouseAccountDialog.tsx",
      "client/src/components/admin/workspace-13-user-record.tsx",
    ]) {
      const source = ts.createSourceFile(
        file,
        fs.readFileSync(file, "utf8"),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX
      );
      expect(
        (source as ts.SourceFile & { parseDiagnostics: unknown[] })
          .parseDiagnostics,
        file
      ).toEqual([]);
    }
  });
  it("原不可變安全接線保留：8 字密碼、session、倉範圍、原角色未知鎖與確認", () => {
    const warehouse = fs.readFileSync(
      "client/src/components/WarehouseAccountDialog.tsx",
      "utf8"
    );
    for (const guard of [
      "password.length < 8",
      "fullManager",
      'mode === "reuse" && !selected',
      "existingUserId: selected!.id",
      "warehouseIds: ids",
      "attemptedActor.current !== currentActor.current",
      "retry: false",
    ])
      expect(warehouse).toContain(guard);
    expect(warehouse).not.toContain("clear(); setMode(value");
    const roles = fs.readFileSync(
      "client/src/pages/admin/RoleAssignmentPanel.tsx",
      "utf8"
    );
    for (const guard of [
      "state.unconfirmed",
      "setUnconfirmed(true)",
      "onBlockedChange",
      "useWACurrent",
      "請只讀取目前指派，不自動重送",
    ])
      expect(roles).toContain(guard);
    const users = fs.readFileSync(
      "client/src/pages/admin/AdminUsers.tsx",
      "utf8"
    );
    for (const guard of [
      "確認切換為會員身份",
      "resetWebSession()",
      "broadcastWebSessionReset()",
      "await clearing",
      "確認刪除帳號",
      "確認重設密碼",
      "handleExportBeforeDelete",
    ])
      expect(users).toContain(guard);
    expect(users).toMatch(/sourceId:\s*mergeSourceUser\.id,\s*targetId:\s*mergeTargetUser\.id/);
    expect(users).not.toContain("<Tabs");
  });
});
