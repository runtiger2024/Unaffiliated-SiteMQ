import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { activityLogs, systemSettings } from "../../drizzle/schema";
import { UI_TEXT_CATALOG, UI_TEXT_SETTING_KEY } from "../../shared/uiText";
import { getDb } from "../db";
import { persistentActor } from "./adminPermissionMatrix";

export type UiTextCatalogEntry = (typeof UI_TEXT_CATALOG)[number];
export type UiTextOverride = { title: string; body: string };
export type UiTextContent = {
  revision: number;
  overrides: Record<string, UiTextOverride>;
};
export type UiTextAdminEntry = UiTextCatalogEntry &
  UiTextOverride & {
    customized: boolean;
  };
export type UiTextActor = { id: number; email?: string | null };
export type UiTextDatabase = Pick<
  NonNullable<Awaited<ReturnType<typeof getDb>>>,
  "select" | "insert" | "update" | "transaction"
>;
export type UiTextDatabaseFactory = () => Promise<UiTextDatabase | null>;

const unsafePlainText =
  /[<>\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/;
const scriptScheme = /(?:javascript|vbscript)\s*:|data\s*:\s*text\/html/i;
export function isUiTextPlainText(value: string): boolean {
  return !unsafePlainText.test(value) && !scriptScheme.test(value);
}

const titleSchema = z
  .string()
  .max(120, "標題最多 120 字")
  .refine(isUiTextPlainText, "標題僅接受純文字");
const bodySchema = z
  .string()
  .max(4000, "正文最多 4000 字")
  .refine(isUiTextPlainText, "正文僅接受純文字");
const revisionSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const overrideSchema = z
  .object({ title: titleSchema, body: bodySchema })
  .strict();
const contentSchema = z
  .object({
    revision: revisionSchema,
    overrides: z.record(z.string(), overrideSchema),
  })
  .strict();

export const uiTextSaveInputSchema = z
  .object({
    id: z.string().min(1).max(128),
    expectedRevision: revisionSchema,
    title: titleSchema,
    body: bodySchema,
    restoreDefault: z.boolean().optional(),
  })
  .strict();
export type UiTextSaveInput = z.infer<typeof uiTextSaveInputSchema>;

export function parseUiTextSaveInput(input: unknown): UiTextSaveInput {
  const parsed = uiTextSaveInputSchema.safeParse(input);
  if (!parsed.success) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "文字內容或參數格式不正確",
    });
  }
  return parsed.data;
}

export function requireUiTextNoInput(input: unknown): undefined {
  if (input !== undefined) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "此查詢不接受參數" });
  }
  return undefined;
}

export function emptyUiTextContent(): UiTextContent {
  return { revision: 0, overrides: {} };
}

export function decodeUiTextContent(value: unknown): UiTextContent {
  const parsed = contentSchema.safeParse(value);
  if (!parsed.success) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "文字設定格式異常，請聯絡管理員",
    });
  }
  return parsed.data;
}

function catalogEntry(id: string): UiTextCatalogEntry {
  const entry = UI_TEXT_CATALOG.find(item => item.id === id);
  if (!entry)
    throw new TRPCError({ code: "BAD_REQUEST", message: "找不到此文字項目" });
  return entry;
}

export function resolveUiTextEntry(
  content: UiTextContent,
  entry: UiTextCatalogEntry
): UiTextAdminEntry {
  const override =
    entry.mode === "editable" && Object.hasOwn(content.overrides, entry.id)
      ? content.overrides[entry.id]
      : undefined;
  const title = override?.title ?? entry.defaultTitle;
  const body = override?.body ?? entry.defaultBody;
  return {
    ...entry,
    title,
    body,
    customized: title !== entry.defaultTitle || body !== entry.defaultBody,
  };
}

export function projectAdminUiText(content: UiTextContent) {
  return {
    revision: content.revision,
    entries: UI_TEXT_CATALOG.map(entry => resolveUiTextEntry(content, entry)),
  };
}

export function projectPublicUiText(content: UiTextContent) {
  return {
    revision: content.revision,
    entries: UI_TEXT_CATALOG.filter(
      entry =>
        entry.mode === "editable" &&
        (entry.audience === "client" || entry.audience === "both")
    ).map(entry => {
      const { id, title, body } = resolveUiTextEntry(content, entry);
      return { id, title, body };
    }),
  };
}

export function applyUiTextSave(content: UiTextContent, rawInput: unknown) {
  const input = parseUiTextSaveInput(rawInput);
  const entry = catalogEntry(input.id);
  if (entry.mode !== "editable") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: entry.ownerPath
        ? "此項目請至原設定頁面修改"
        : "此項為固定操作規則，無法直接修改",
    });
  }
  if (content.revision !== input.expectedRevision) {
    throw new TRPCError({
      code: "CONFLICT",
      message: "文字已被更新，請重新讀取後再保存",
    });
  }
  if (content.revision >= Number.MAX_SAFE_INTEGER) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "文字版本已達上限，請聯絡管理員",
    });
  }
  const overrides = Object.fromEntries(Object.entries(content.overrides));
  if (
    input.restoreDefault ||
    (input.title === entry.defaultTitle && input.body === entry.defaultBody)
  ) {
    delete overrides[entry.id];
  } else {
    Object.defineProperty(overrides, entry.id, {
      value: { title: input.title, body: input.body },
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  const next: UiTextContent = { revision: content.revision + 1, overrides };
  return { content: next, entry: resolveUiTextEntry(next, entry) };
}

async function database(getDatabase: UiTextDatabaseFactory) {
  const db = await getDatabase();
  if (!db)
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "文字服務暫時無法使用",
    });
  return db;
}

function serviceError(error: unknown, message: string): never {
  if (error instanceof TRPCError) throw error;
  throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message });
}

export async function readUiTextContent(
  getDatabase: UiTextDatabaseFactory = getDb
): Promise<UiTextContent> {
  try {
    const db = await database(getDatabase);
    const rows = await db
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, UI_TEXT_SETTING_KEY))
      .limit(1);
    return rows.length
      ? decodeUiTextContent(rows[0].value)
      : emptyUiTextContent();
  } catch (error) {
    return serviceError(error, "文字內容暫時無法讀取");
  }
}

export async function listAdminUiText(
  getDatabase: UiTextDatabaseFactory = getDb
) {
  return projectAdminUiText(await readUiTextContent(getDatabase));
}

export async function readPublicUiText(
  getDatabase: UiTextDatabaseFactory = getDb
) {
  return projectPublicUiText(await readUiTextContent(getDatabase));
}

export async function saveUiTextContent(
  actor: UiTextActor,
  rawInput: unknown,
  getDatabase: UiTextDatabaseFactory = getDb
): Promise<{ revision: number; entry: UiTextAdminEntry }> {
  const input = parseUiTextSaveInput(rawInput);
  if (!Number.isSafeInteger(actor?.id) || actor.id <= 0) {
    throw new TRPCError({ code: "FORBIDDEN", message: "無法確認管理權限" });
  }
  try {
    const db = await database(getDatabase);
    return await db.transaction(async tx => {
      await tx
        .insert(systemSettings)
        .values({
          key: UI_TEXT_SETTING_KEY,
          value: emptyUiTextContent(),
          category: "content",
          group: "ui_text",
          type: "json",
          description: "介面純文字內容",
        })
        .onConflictDoNothing({ target: systemSettings.key });
      const [row] = await tx
        .select({ value: systemSettings.value })
        .from(systemSettings)
        .where(eq(systemSettings.key, UI_TEXT_SETTING_KEY))
        .for("update");
      if (!row)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "文字保存結果未確認，請重新讀取",
        });

      const currentActor = await persistentActor(tx, actor.id, true);
      if (
        !currentActor.full &&
        !currentActor.permissions.includes("settings")
      ) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "需要系統設定管理權限",
        });
      }
      const previous = decodeUiTextContent(row.value);
      const next = applyUiTextSave(previous, input);
      const [saved] = await tx
        .update(systemSettings)
        .set({ value: next.content, updatedAt: new Date() })
        .where(eq(systemSettings.key, UI_TEXT_SETTING_KEY))
        .returning({ value: systemSettings.value });
      if (!saved)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "文字保存結果未確認，請重新讀取",
        });
      const savedContent = decodeUiTextContent(saved.value);
      const savedEntry = resolveUiTextEntry(
        savedContent,
        catalogEntry(input.id)
      );
      if (
        savedContent.revision !== next.content.revision ||
        savedEntry.title !== next.entry.title ||
        savedEntry.body !== next.entry.body
      ) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "文字保存結果未確認，請重新讀取",
        });
      }
      const [audit] = await tx
        .insert(activityLogs)
        .values({
          action: "UPDATE_UI_TEXT",
          targetId: UI_TEXT_SETTING_KEY,
          userId: currentActor.user.id,
          userEmail: currentActor.user.email ?? "",
          details: JSON.stringify({
            id: input.id,
            previousRevision: previous.revision,
            revision: savedContent.revision,
            restoreDefault: input.restoreDefault === true,
            customized: savedEntry.customized,
            before: (() => {
              const { title, body } = resolveUiTextEntry(
                previous,
                catalogEntry(input.id)
              );
              return { title, body };
            })(),
            after: { title: savedEntry.title, body: savedEntry.body },
          }),
        })
        .returning({ id: activityLogs.id });
      if (!audit)
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "文字保存結果未確認，請重新讀取",
        });
      return { revision: savedContent.revision, entry: savedEntry };
    });
  } catch (error) {
    return serviceError(error, "文字暫時無法保存，請重新讀取後核對");
  }
}
