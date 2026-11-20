import { and, eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { users, type InsertUser, type User } from "../../drizzle/schema";
import { CompanyInvoiceValidationError, normalizeCompanyInvoiceDetails } from "./companyInvoice";
import { effectiveInvoiceEmail, invoiceEmailPairInputSchema, legacyInvoiceEmailInputSchema, InvoiceEmailPersistenceError, type InvoiceEmailStore, type InvoiceEmailTransaction } from "./v414InvoiceEmail";

type DatabaseFactory = () => Promise<NodePgDatabase<any> | null>;
const profileInput = z.object({
  name: z.string().max(128).transform(v => v.trim()).optional(),
  phone: z.string().max(128).transform(v => v.trim()).optional(),
  defaultAddress: z.string().max(500).transform(v => v.trim()).optional(),
  defaultTaxId: z.string().optional(),
  defaultInvoiceTitle: z.string().optional(),
  email: z.unknown().optional(),
  invoiceEmail: z.unknown().optional(),
  confirmInvoiceEmail: z.unknown().optional(),
  notificationPrefs: z.object({ email: z.boolean().optional(), line: z.boolean().optional() }).strict().optional(),
}).strict();

export function parseAppProfilePatch(input: unknown): Partial<InsertUser> {
  const values = profileInput.parse(input);
  const patch: Partial<InsertUser> = {};
  for (const key of ["name", "phone", "defaultAddress"] as const) if (values[key] !== undefined) patch[key] = values[key];
  if (values.defaultTaxId !== undefined || values.defaultInvoiceTitle !== undefined) {
    if (values.defaultTaxId === undefined || values.defaultInvoiceTitle === undefined) throw new TRPCError({ code: "BAD_REQUEST", message: "公司統編與發票抬頭須同時提供" });
    try {
      const company = normalizeCompanyInvoiceDetails({ taxId: values.defaultTaxId, invoiceTitle: values.defaultInvoiceTitle });
      patch.defaultTaxId = company.taxId; patch.defaultInvoiceTitle = company.invoiceTitle;
    } catch (error) {
      if (error instanceof CompanyInvoiceValidationError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      throw error;
    }
  }
  const newPair = values.invoiceEmail !== undefined || values.confirmInvoiceEmail !== undefined;
  if (newPair && values.email !== undefined) throw new TRPCError({ code: "BAD_REQUEST", message: "請使用同一組發票寄送 Email 欄位" });
  if (newPair) patch.invoiceEmail = invoiceEmailPairInputSchema.parse({ email: values.invoiceEmail, confirmEmail: values.confirmInvoiceEmail }).email;
  else if (values.email !== undefined) patch.invoiceEmail = legacyInvoiceEmailInputSchema.parse({ email: values.email }).email;
  if (values.notificationPrefs !== undefined) patch.notificationPrefs = values.notificationPrefs;
  if (!Object.keys(patch).length) throw new TRPCError({ code: "BAD_REQUEST", message: "沒有可更新的欄位" });
  return patch;
}
function assertActor(actorId: number) { if (!Number.isSafeInteger(actorId) || actorId < 1) throw new TRPCError({ code: "UNAUTHORIZED", message: "請重新登入" }); }
function assertSameActive(row: User | undefined, actorId: number): asserts row is User { if (!row || row.id !== actorId || !row.isActive) throw new TRPCError({ code: "FORBIDDEN", message: "請重新登入" }); }

/** Shared production/test adapter, never a test bypass of getDb. */
export function createInvoiceEmailStore(getDatabase: DatabaseFactory): InvoiceEmailStore {
  return {
    async transaction<T>(work: (tx: InvoiceEmailTransaction) => Promise<T>): Promise<T> {
      const db = await getDatabase(); if (!db) throw new InvoiceEmailPersistenceError();
      return db.transaction(async tx => work({
        async writeInvoiceEmail(actorId, patch) {
          assertActor(actorId);
          const [before] = await tx.select().from(users).where(eq(users.id, actorId)).for("update");
          assertSameActive(before, actorId);
          const [row] = await tx.update(users).set({ invoiceEmail: patch.invoiceEmail, updatedAt: new Date() }).where(and(eq(users.id, actorId), eq(users.isActive, true))).returning({ id: users.id, invoiceEmail: users.invoiceEmail });
          return row ?? null;
        },
        async readInvoiceEmail(actorId) {
          const [row] = await tx.select({ id: users.id, invoiceEmail: users.invoiceEmail }).from(users).where(and(eq(users.id, actorId), eq(users.isActive, true))).limit(1);
          return row ?? null;
        },
      }));
    },
  };
}

/** Validation completes before opening a transaction. One actor mutex, one write,
 * same-transaction RETURNING and readback. Identity fields cannot enter patch. */
export function createAppProfileStore(getDatabase: DatabaseFactory) {
  return {
    async update(actorId: number, input: unknown) {
      assertActor(actorId);
      const patch = parseAppProfilePatch(input);
      const db = await getDatabase(); if (!db) throw new InvoiceEmailPersistenceError();
      return db.transaction(async tx => {
        const [before] = await tx.select().from(users).where(eq(users.id, actorId)).for("update");
        assertSameActive(before, actorId);
        if (patch.notificationPrefs?.line === true && !before.lineUserId) throw new TRPCError({ code: "BAD_REQUEST", message: "請先綁定 LINE 再啟用商城提醒" });
        const values = { ...patch, ...(patch.notificationPrefs !== undefined ? { notificationPrefs: { ...(before.notificationPrefs ?? {}), ...patch.notificationPrefs } } : {}), updatedAt: new Date() };
        const [returned] = await tx.update(users).set(values).where(and(eq(users.id, actorId), eq(users.isActive, true))).returning();
        assertSameActive(returned, actorId);
        const [reread] = await tx.select().from(users).where(eq(users.id, actorId)).limit(1);
        assertSameActive(reread, actorId);
        for (const [key, value] of Object.entries(values)) {
          if (key === "updatedAt") continue;
          if (JSON.stringify(returned[key as keyof User]) !== JSON.stringify(value) || JSON.stringify(reread[key as keyof User]) !== JSON.stringify(value)) throw new InvoiceEmailPersistenceError();
        }
        const delivery = effectiveInvoiceEmail(reread);
        return { success: true as const, id: actorId, invoiceEmail: reread.invoiceEmail, effectiveInvoiceEmail: delivery };
      });
    },
  };
}
