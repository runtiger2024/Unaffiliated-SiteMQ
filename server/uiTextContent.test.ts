import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from "vitest";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { and, eq, inArray } from "drizzle-orm";
import {
  activityLogs,
  adminRoleAssignments,
  adminRoles,
  systemSettings,
  users,
} from "../drizzle/schema";
import { UI_TEXT_CATALOG, UI_TEXT_SETTING_KEY } from "../shared/uiText";
import {
  applyUiTextSave,
  decodeUiTextContent,
  emptyUiTextContent,
  isUiTextPlainText,
  listAdminUiText,
  parseUiTextSaveInput,
  projectAdminUiText,
  projectPublicUiText,
  readPublicUiText,
  readUiTextContent,
  requireUiTextNoInput,
  saveUiTextContent,
  type UiTextCatalogEntry,
  type UiTextDatabaseFactory,
} from "./services/uiTextContent";

function firstEntry(predicate: (entry: UiTextCatalogEntry) => boolean) {
  const entry = UI_TEXT_CATALOG.find(predicate);
  if (!entry) throw new Error("UI_TEXT_CATALOG_MISSING_TEST_CATEGORY");
  return entry;
}
const editable = () => firstEntry(entry => entry.mode === "editable");
const publicEditable = () =>
  firstEntry(entry => entry.mode === "editable" && entry.audience !== "admin");
const linked = () =>
  firstEntry(entry => entry.mode === "linked" && Boolean(entry.ownerPath));
function input(id = editable().id, expectedRevision = 0) {
  return { id, expectedRevision, title: "測試標題", body: "測試正文\n第二行" };
}

function expectCode(run: () => unknown, code: string) {
  try {
    run();
    throw new Error("EXPECTED_REJECTION");
  } catch (error) {
    expect(error).toMatchObject({ code });
  }
}

describe("uiTextContent domain", () => {
  it("目錄具有可編輯、linked 與公開項目，識別碼唯一", () => {
    expect(UI_TEXT_SETTING_KEY).toBe("ui_text_content_v1");
    expect(new Set(UI_TEXT_CATALOG.map(entry => entry.id)).size).toBe(
      UI_TEXT_CATALOG.length
    );
    expect(editable().mode).toBe("editable");
    expect(linked().ownerPath).toBeTruthy();
    expect(publicEditable().audience).not.toBe("admin");
  });

  it("缺少覆寫時使用完整預設與版本零", () => {
    const content = emptyUiTextContent();
    const result = projectAdminUiText(content);
    expect(result.revision).toBe(0);
    expect(result.entries).toHaveLength(UI_TEXT_CATALOG.length);
    for (const entry of result.entries) {
      expect(entry.title).toBe(entry.defaultTitle);
      expect(entry.body).toBe(entry.defaultBody);
      expect(entry.customized).toBe(false);
    }
  });

  it("公開清單僅含 client/both 的 editable 與三個欄位", () => {
    const hidden = UI_TEXT_CATALOG.filter(
      entry => entry.audience === "admin" || entry.mode === "linked"
    );
    const content = emptyUiTextContent();
    for (const entry of UI_TEXT_CATALOG)
      content.overrides[entry.id] = { title: "私人覆寫", body: "人員與秘密" };
    content.overrides["not_in_catalog"] = { title: "秘密", body: "不得輸出" };
    const result = projectPublicUiText(content);
    expect(result.entries.map(entry => entry.id)).toEqual(
      UI_TEXT_CATALOG.filter(
        entry => entry.mode === "editable" && entry.audience !== "admin"
      ).map(entry => entry.id)
    );
    for (const entry of result.entries) {
      expect(Object.keys(entry).sort()).toEqual(["body", "id", "title"]);
      expect(hidden.some(item => item.id === entry.id)).toBe(false);
    }
    expect(result.entries.some(entry => entry.id === "not_in_catalog")).toBe(
      false
    );
  });

  it("linked 保留 ownerPath 且忽略任何覆寫", () => {
    const entry = linked();
    const content = emptyUiTextContent();
    content.overrides[entry.id] = { title: "不應套用", body: "不應套用" };
    const actual = projectAdminUiText(content).entries.find(
      item => item.id === entry.id
    )!;
    expect(actual.ownerPath).toBe(entry.ownerPath);
    expect(actual.title).toBe(entry.defaultTitle);
    expect(actual.body).toBe(entry.defaultBody);
    expect(actual.customized).toBe(false);
    expectCode(() => applyUiTextSave(content, input(entry.id)), "FORBIDDEN");
    expectCode(
      () =>
        applyUiTextSave(content, { ...input(entry.id), restoreDefault: true }),
      "FORBIDDEN"
    );
  });

  it("固定操作規則可核對原文但沒有假設定入口，拒絕保存與恢復", () => {
    const entry = firstEntry(item => item.mode === "linked" && !item.ownerPath);
    const content = emptyUiTextContent();
    const actual = projectAdminUiText(content).entries.find(
      item => item.id === entry.id
    )!;
    expect(actual.ownerPath).toBeUndefined();
    expect(actual.body).toBe(entry.defaultBody);
    expect(() => applyUiTextSave(content, input(entry.id))).toThrow(
      "此項為固定操作規則，無法直接修改"
    );
    expectCode(
      () =>
        applyUiTextSave(content, { ...input(entry.id), restoreDefault: true }),
      "FORBIDDEN"
    );
    expect(content).toEqual(emptyUiTextContent());
  });

  it("拒絕未知識別碼與保留原內容", () => {
    const content = emptyUiTextContent();
    for (const id of [
      "unknown_ui_text_key",
      "__proto__",
      "constructor",
      UI_TEXT_SETTING_KEY,
    ]) {
      if (!UI_TEXT_CATALOG.some(entry => entry.id === id)) {
        expectCode(() => applyUiTextSave(content, input(id)), "BAD_REQUEST");
      }
    }
    expect(content).toEqual(emptyUiTextContent());
  });

  it.each([
    { expectedRevision: -1 },
    { expectedRevision: 0.5 },
    { expectedRevision: Number.MAX_SAFE_INTEGER + 1 },
    { title: "標".repeat(121) },
    { body: "文".repeat(4001) },
    { body: "<b>HTML</b>" },
    { body: "<script>alert(1)</script>" },
    { body: "javascript:alert(1)" },
    { body: "\u0000控制符" },
    { body: "\t控制符" },
    { body: "\u001b[31m終端控制" },
    { body: "\u202e方向控制" },
    { extra: "不可繞過" },
    { ownerPath: "/admin/settings" },
    { restoreDefault: "true" },
    { restoreDefault: true, body: "<script>bad</script>" },
  ])("拒絕無效或非純文字參數 %#", patch => {
    expectCode(
      () => parseUiTextSaveInput({ ...input(), ...patch }),
      "BAD_REQUEST"
    );
  });

  it("接受上限與換行、保留純文字不做 HTML 轉換", () => {
    const parsed = parseUiTextSaveInput({
      ...input(),
      title: "標".repeat(120),
      body: "文".repeat(4000),
    });
    expect(parsed.title.length).toBe(120);
    expect(parsed.body.length).toBe(4000);
    expect(isUiTextPlainText("第一行\r\n第二行，價格 & 說明")).toBe(true);
    expect(parseUiTextSaveInput({ ...input(), title: "", body: "" }).body).toBe(
      ""
    );
  });

  it("列表拒絕所有參數", () => {
    expect(requireUiTextNoInput(undefined)).toBeUndefined();
    for (const value of [null, {}, { key: "secrets" }, "", 0]) {
      expectCode(() => requireUiTextNoInput(value), "BAD_REQUEST");
    }
  });

  it("保存僅修改指定文字且版本遞增，舊版本不能覆寫", () => {
    const content = emptyUiTextContent();
    content.overrides.other = { title: "原內容", body: "不可遺失" };
    const saved = applyUiTextSave(content, input());
    expect(saved.content.revision).toBe(1);
    expect(saved.entry).toMatchObject({
      title: "測試標題",
      body: "測試正文\n第二行",
      customized: true,
    });
    expect(saved.content.overrides.other).toEqual(content.overrides.other);
    expect(content.revision).toBe(0);
    expect(content.overrides[editable().id]).toBeUndefined();
    expectCode(() => applyUiTextSave(saved.content, input()), "CONFLICT");
  });

  it("恢復預設移除覆寫並遞增全域版本", () => {
    const saved = applyUiTextSave(emptyUiTextContent(), input());
    const restored = applyUiTextSave(saved.content, {
      ...input(editable().id, 1),
      restoreDefault: true,
    });
    expect(restored.content.revision).toBe(2);
    expect(Object.hasOwn(restored.content.overrides, editable().id)).toBe(
      false
    );
    expect(restored.entry).toMatchObject({
      title: editable().defaultTitle,
      body: editable().defaultBody,
      customized: false,
    });
  });

  it("明確保存預設值也不留下 customized", () => {
    const entry = editable();
    const saved = applyUiTextSave(emptyUiTextContent(), {
      ...input(),
      title: entry.defaultTitle,
      body: entry.defaultBody,
    });
    expect(saved.content.overrides).toEqual({});
    expect(saved.entry.customized).toBe(false);
  });

  it("壞掉的持久資料不靜默降回版本零", () => {
    for (const value of [
      null,
      "{}",
      {},
      { revision: -1, overrides: {} },
      { revision: 1, overrides: { x: { title: "<script>", body: "bad" } } },
    ]) {
      expectCode(() => decodeUiTextContent(value), "PRECONDITION_FAILED");
    }
    expect(decodeUiTextContent({ revision: 7, overrides: {} }).revision).toBe(
      7
    );
  });
});

const pgEnabled = process.env.UI_TEXT_TEST_PG === "1";
let pool: Pool | undefined;
let pgVerified = false;
let db: ReturnType<typeof drizzle>;
let factory: UiTextDatabaseFactory;
let adminId: number;
let delegatedId: number;
let blockedId: number;
let inactiveId: number;
let roleId: number;
let unrelatedKey: string;
const actorIds: number[] = [];

async function cleanupPg() {
  if (!pool || !pgVerified) return;
  await db
    .delete(activityLogs)
    .where(
      and(
        eq(activityLogs.targetId, UI_TEXT_SETTING_KEY),
        inArray(activityLogs.userId, actorIds)
      )
    );
  await db
    .delete(systemSettings)
    .where(
      inArray(
        systemSettings.key,
        [UI_TEXT_SETTING_KEY, unrelatedKey].filter(Boolean)
      )
    );
  if (actorIds.length) {
    await db
      .delete(adminRoleAssignments)
      .where(inArray(adminRoleAssignments.userId, actorIds));
    await db.delete(users).where(inArray(users.id, actorIds));
  }
  if (roleId) await db.delete(adminRoles).where(eq(adminRoles.id, roleId));
  actorIds.length = 0;
}

describe.skipIf(!pgEnabled)(
  "uiTextContent real PostgreSQL (explicit parent-provided fixture)",
  () => {
    beforeAll(async () => {
      const value = process.env.UI_TEXT_TEST_DATABASE_URL;
      if (!value) throw new Error("UI_TEXT_TEST_DATABASE_URL_REQUIRED");
      const url = new URL(value);
      if (
        !["postgres:", "postgresql:"].includes(url.protocol) ||
        url.hostname !== "127.0.0.1" ||
        url.pathname !== "/ui_text_content_qa" ||
        !url.port ||
        url.search ||
        url.hash ||
        process.env.DATABASE_URL
      ) {
        throw new Error("UI_TEXT_TEST_DEDICATED_LOCAL_DATABASE_REQUIRED");
      }
      pool = new Pool({
        connectionString: value,
        ssl: false,
        max: 6,
        options: "-c statement_timeout=15000 -c lock_timeout=8000",
      });
      const identity = await pool.query(
        "SELECT current_database() AS name, inet_server_addr()::text AS host"
      );
      expect(identity.rows[0]).toMatchObject({
        name: "ui_text_content_qa",
        host: "127.0.0.1",
      });
      db = drizzle(pool);
      factory = async () => db;
      await db
        .select({ key: systemSettings.key })
        .from(systemSettings)
        .limit(1);
      await db.select({ id: activityLogs.id }).from(activityLogs).limit(1);
      await db.select({ id: users.id }).from(users).limit(1);
      await db.select({ id: adminRoles.id }).from(adminRoles).limit(1);
      await db
        .select({ id: adminRoleAssignments.id })
        .from(adminRoleAssignments)
        .limit(1);
      if (
        (
          await db
            .select()
            .from(systemSettings)
            .where(eq(systemSettings.key, UI_TEXT_SETTING_KEY))
        ).length
      ) {
        throw new Error("UI_TEXT_TEST_NAMESPACE_MUST_START_EMPTY");
      }
      pgVerified = true;
    });

    beforeEach(async () => {
      const token = randomUUID();
      unrelatedKey = `ui_text_test_other_${token}`;
      const [role] = await db
        .insert(adminRoles)
        .values({
          name: `ui_text_test_${token}`,
          permissions: ["settings"],
          isActive: true,
        })
        .returning({ id: adminRoles.id });
      roleId = role.id;
      for (const [kind, role, active] of [
        ["admin", "admin", true],
        ["delegated", "user", true],
        ["blocked", "user", true],
        ["inactive", "admin", false],
      ] as const) {
        const [created] = await db
          .insert(users)
          .values({
            openId: `uitext:${kind}:${token}`,
            email: `${kind}@ui-text.invalid`,
            role,
            isActive: active,
            permissions: [],
          })
          .returning({ id: users.id });
        actorIds.push(created.id);
      }
      [adminId, delegatedId, blockedId, inactiveId] = actorIds;
      await db
        .insert(adminRoleAssignments)
        .values({ userId: delegatedId, roleId, assignedBy: adminId });
      await db
        .insert(systemSettings)
        .values({
          key: unrelatedKey,
          value: { secret: "synthetic-do-not-expose", ruleValue: 12345 },
        });
    });

    afterEach(cleanupPg);
    afterAll(async () => {
      await pool?.end();
    });

    async function logs() {
      return db
        .select()
        .from(activityLogs)
        .where(eq(activityLogs.targetId, UI_TEXT_SETTING_KEY));
    }

    it("首次保存、讀回、公開投影及同交易稽核；不碰其他設定", async () => {
      expect((await readUiTextContent(factory)).revision).toBe(0);
      const result = await saveUiTextContent(
        { id: adminId, email: "forged@invalid" },
        input(publicEditable().id),
        factory
      );
      expect(result.revision).toBe(1);
      expect(result.entry.body).toBe(input().body);
      expect((await listAdminUiText(factory)).revision).toBe(1);
      const publicResult = await readPublicUiText(factory);
      expect(
        publicResult.entries.find(entry => entry.id === publicEditable().id)
          ?.body
      ).toBe(input().body);
      expect(JSON.stringify(publicResult)).not.toContain("@ui-text.invalid");
      expect(JSON.stringify(publicResult)).not.toContain(
        "synthetic-do-not-expose"
      );
      expect(
        (
          await db
            .select({ value: systemSettings.value })
            .from(systemSettings)
            .where(eq(systemSettings.key, unrelatedKey))
        )[0].value
      ).toEqual({ secret: "synthetic-do-not-expose", ruleValue: 12345 });
      const audit = await logs();
      expect(audit).toHaveLength(1);
      expect(audit[0]).toMatchObject({
        userId: adminId,
        userEmail: "admin@ui-text.invalid",
        action: "UPDATE_UI_TEXT",
      });
      expect(JSON.parse(audit[0].details!)).toMatchObject({
        id: publicEditable().id,
        previousRevision: 0,
        revision: 1,
      });
    });

    it("交易重新確認 active actor 與 settings 權限並回滾首次插入", async () => {
      await expect(
        saveUiTextContent({ id: blockedId }, input(), factory)
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        saveUiTextContent({ id: inactiveId }, input(), factory)
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect(
        await db
          .select()
          .from(systemSettings)
          .where(eq(systemSettings.key, UI_TEXT_SETTING_KEY))
      ).toHaveLength(0);
      expect(await logs()).toHaveLength(0);
      const saved = await saveUiTextContent(
        { id: delegatedId },
        input(),
        factory
      );
      expect(saved.revision).toBe(1);
      await db
        .update(adminRoles)
        .set({ isActive: false })
        .where(eq(adminRoles.id, roleId));
      await expect(
        saveUiTextContent({ id: delegatedId }, input(editable().id, 1), factory)
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      expect((await readUiTextContent(factory)).revision).toBe(1);
    });

    it("未知項目、linked、無效內容與 stale revision 均不留下日誌或更新", async () => {
      await expect(
        saveUiTextContent(
          { id: adminId },
          input("unknown_ui_text_key"),
          factory
        )
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(
        saveUiTextContent({ id: adminId }, input(linked().id), factory)
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        saveUiTextContent(
          { id: adminId },
          { ...input(), body: "<script>bad</script>" },
          factory
        )
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
      expect(await logs()).toHaveLength(0);
      expect(
        await db
          .select()
          .from(systemSettings)
          .where(eq(systemSettings.key, UI_TEXT_SETTING_KEY))
      ).toHaveLength(0);
      await saveUiTextContent({ id: adminId }, input(), factory);
      await expect(
        saveUiTextContent(
          { id: adminId },
          { ...input(), title: "舊畫面覆寫" },
          factory
        )
      ).rejects.toMatchObject({ code: "CONFLICT" });
      expect((await readUiTextContent(factory)).revision).toBe(1);
      expect(await logs()).toHaveLength(1);
    });

    it("兩個首次保存同版本只有一個提交，不丟失內容", async () => {
      const results = await Promise.allSettled([
        saveUiTextContent(
          { id: adminId },
          { ...input(), title: "管理員甲" },
          factory
        ),
        saveUiTextContent(
          { id: delegatedId },
          { ...input(), title: "管理員乙" },
          factory
        ),
      ]);
      expect(
        results.filter(result => result.status === "fulfilled")
      ).toHaveLength(1);
      const rejected = results.find(
        result => result.status === "rejected"
      ) as PromiseRejectedResult;
      expect(rejected.reason).toMatchObject({ code: "CONFLICT" });
      expect((await readUiTextContent(factory)).revision).toBe(1);
      expect(await logs()).toHaveLength(1);
    });

    it("恢復預設持久化，正文空白不被 fallback 改寫", async () => {
      const blank = await saveUiTextContent(
        { id: adminId },
        { ...input(), title: "", body: "" },
        factory
      );
      expect(blank.entry).toMatchObject({ title: "", body: "" });
      const result = await saveUiTextContent(
        { id: adminId },
        { ...input(editable().id, 1), restoreDefault: true },
        factory
      );
      expect(result.revision).toBe(2);
      expect(result.entry).toMatchObject({
        title: editable().defaultTitle,
        body: editable().defaultBody,
        customized: false,
      });
      expect(
        Object.hasOwn(
          (await readUiTextContent(factory)).overrides,
          editable().id
        )
      ).toBe(false);
      expect(await logs()).toHaveLength(2);
    });

    it("真實外層交易失敗時文字及稽核一起回滾，不模擬服務", async () => {
      const sentinel = new Error("UI_TEXT_EXPECTED_OUTER_ROLLBACK");
      await expect(
        db.transaction(async tx => {
          const rollbackFactory: UiTextDatabaseFactory = async () => tx;
          await saveUiTextContent({ id: adminId }, input(), rollbackFactory);
          expect(
            (
              await tx
                .select()
                .from(systemSettings)
                .where(eq(systemSettings.key, UI_TEXT_SETTING_KEY))
            )[0].value.revision
          ).toBe(1);
          expect(
            await tx
              .select()
              .from(activityLogs)
              .where(eq(activityLogs.targetId, UI_TEXT_SETTING_KEY))
          ).toHaveLength(1);
          throw sentinel;
        })
      ).rejects.toBe(sentinel);
      expect((await readUiTextContent(factory)).revision).toBe(0);
      expect(await logs()).toHaveLength(0);
    });
  }
);
