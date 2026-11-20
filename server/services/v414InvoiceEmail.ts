import { z } from "zod";

/**
 * V414 delivery-only contract, wired locally through a parent-owned transaction
 * adapter. Formal schema execution and release remain parent-gated; offline
 * memory tests are not PostgreSQL proof. Never adapt this contract to users.email.
 * Matching text is typo prevention, not email ownership verification.
 */
export const normalizedInvoiceEmailSchema = z.string()
  .trim()
  .toLowerCase()
  .min(1, "請輸入發票寄送 Email")
  .max(320, "發票寄送 Email 不可超過 320 字元")
  .email("請輸入有效的 Email 格式");

export const invoiceEmailPairInputSchema = z.object({
  email: normalizedInvoiceEmailSchema,
  confirmEmail: normalizedInvoiceEmailSchema,
}).strict().refine(input => input.email === input.confirmEmail, {
  path: ["confirmEmail"],
  message: "兩次輸入的 Email 不一致",
});

// Compatibility for old clients only; new UI must use the matching pair.
export const legacyInvoiceEmailInputSchema = z.object({
  email: normalizedInvoiceEmailSchema,
}).strict();

export type InvoiceEmailRow = Readonly<{ id: number; invoiceEmail: string | null }>;
export type InvoiceEmailPatch = Readonly<{ invoiceEmail: string }>;

/**
 * Both operations must use the SAME PostgreSQL transaction. The adapter must
 * UPDATE users SET invoiceEmail = ... WHERE id = actorId RETURNING id, invoiceEmail
 * and must throw on unavailable DB/schema. No mail, OTP, session issuance,
 * identity uniqueness checks, account merge, or identity field writes.
 * Transaction promise resolves only AFTER commit, rejects on rollback/commit failure.
 */
export interface InvoiceEmailTransaction {
  writeInvoiceEmail(actorId: number, patch: InvoiceEmailPatch): Promise<InvoiceEmailRow | null>;
  readInvoiceEmail(actorId: number): Promise<InvoiceEmailRow | null>;
}

export interface InvoiceEmailStore {
  transaction<T>(work: (tx: InvoiceEmailTransaction) => Promise<T>): Promise<T>;
}

export class InvoiceEmailPersistenceError extends Error {
  constructor() {
    // Do not include an address, token, actor identity or driver details.
    super("發票寄送 Email 暫時無法確認儲存，請保留輸入並重新確認");
    this.name = "InvoiceEmailPersistenceError";
  }
}

function assertActorId(actorId: number): void {
  if (!Number.isSafeInteger(actorId) || actorId <= 0) {
    throw new InvoiceEmailPersistenceError();
  }
}

function assertSavedRow(row: InvoiceEmailRow | null, actorId: number, email: string): void {
  if (!row || row.id !== actorId || row.invoiceEmail !== email) {
    throw new InvoiceEmailPersistenceError();
  }
}

async function saveNormalizedInvoiceEmail(
  actorId: number,
  email: string,
  store: InvoiceEmailStore,
) {
  assertActorId(actorId);
  if (!store || typeof store.transaction !== "function") throw new InvoiceEmailPersistenceError();
  // Store is explicit: no implicit connection, global adapter or identity fallback.
  return store.transaction(async tx => {
    const returned = await tx.writeInvoiceEmail(actorId, Object.freeze({ invoiceEmail: email }));
    assertSavedRow(returned, actorId, email);
    const reread = await tx.readInvoiceEmail(actorId);
    assertSavedRow(reread, actorId, email);
    // `email` is a compatibility response alias, NOT the identity-email field.
    return { success: true as const, email, invoiceEmail: email, effectiveInvoiceEmail: email };
  });
}

/** Caller supplies actorId solely from protected authenticated context. */
export async function saveInvoiceEmailPair(
  actorId: number,
  input: unknown,
  store: InvoiceEmailStore,
) {
  const { email } = invoiceEmailPairInputSchema.parse(input);
  return saveNormalizedInvoiceEmail(actorId, email, store);
}

/** Old single-field invoice setup/PATCH compatibility; never identity mutation. */
export async function saveLegacyInvoiceEmail(
  actorId: number,
  input: unknown,
  store: InvoiceEmailStore,
) {
  const { email } = legacyInvoiceEmailInputSchema.parse(input);
  return saveNormalizedInvoiceEmail(actorId, email, store);
}

export type InvoiceEmailDefaults = Readonly<{
  invoiceEmail: string | null;
  email: string | null;
}>;

/**
 * NEW invoice/shipment/checkout defaults only. Never call for an existing
 * invoice, mall invoiceSnapshot or frozen sea reservation/intent payload.
 * `email` fallback is delivery-only; it never confers verification or access.
 * Absent invoiceEmail projection is a missing integration, not a legacy value.
 */
export function effectiveInvoiceEmail(user: InvoiceEmailDefaults): string | null {
  if (!user || user.invoiceEmail === undefined) throw new InvoiceEmailPersistenceError();
  const value = user.invoiceEmail ?? user.email;
  if (value === null) return null;
  return normalizedInvoiceEmailSchema.parse(value);
}
