import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import {
  effectiveInvoiceEmail,
  invoiceEmailPairInputSchema,
  normalizedInvoiceEmailSchema,
  saveInvoiceEmailPair,
  saveLegacyInvoiceEmail,
  type InvoiceEmailStore,
  type InvoiceEmailTransaction,
} from "./services/v414InvoiceEmail";

function memoryStore() {
  const identity = Object.freeze({
    id: 17, email: "identity@example.test", emailVerified: false,
    openId: "fixture-open-id", passwordHash: "fixture-not-a-hash",
    passwordResetToken: null, emailVerifyToken: null,
    loginMethod: "line", role: "user", permissions: ["fixture-read"],
  });
  let row = { id: 17, invoiceEmail: "previous@example.test" };
  const calls: Array<[string, number, unknown?]> = [];
  const write = vi.fn(async (actorId: number, patch: { invoiceEmail: string }) => {
    calls.push(["write", actorId, patch]);
    row = { id: actorId, invoiceEmail: patch.invoiceEmail };
    return { ...row };
  });
  const read = vi.fn(async (actorId: number) => {
    calls.push(["read", actorId]);
    return { ...row };
  });
  const store: InvoiceEmailStore = {
    async transaction<T>(work: (tx: InvoiceEmailTransaction) => Promise<T>): Promise<T> {
      const original = { ...row };
      try { return await work({ writeInvoiceEmail: write, readInvoiceEmail: read }); }
      catch (error) { row = original; throw error; }
    },
  };
  const transaction = vi.spyOn(store, "transaction");
  return { store, transaction, write, read, calls, identity, row: () => row };
}

const validPair = { email: "NEW@Example.test ", confirmEmail: " new@example.TEST" };

describe("V414 offline independent invoice-email contract (NOT production integration)", () => {
  it("normalizes before validating format and comparing both fields", () => {
    expect(invoiceEmailPairInputSchema.parse(validPair)).toEqual({ email: "new@example.test", confirmEmail: "new@example.test" });
  });

  it.each([
    ["", ""], ["  ", "  "], ["bad", "bad"], ["a b@example.test", "a b@example.test"],
    ["a@example.test", "b@example.test"], ["a@localhost", "a@localhost"],
    ["a\n@example.test", "a\n@example.test"], ["a@example.test\r\nInjected", "a@example.test\r\nInjected"],
    ["a".repeat(321) + "@example.test", "a".repeat(321) + "@example.test"],
  ])("rejects malformed or nonmatching pair without any transaction (%s)", async (email, confirmEmail) => {
    const fixture = memoryStore();
    await expect(saveInvoiceEmailPair(17, { email, confirmEmail }, fixture.store)).rejects.toThrow();
    expect(fixture.transaction).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
  });

  it.each([
    undefined, null, {}, { email: "a@example.test" },
    { email: 12, confirmEmail: 12 },
    { email: "a@example.test", confirmEmail: "a@example.test", userId: 18 },
    { email: "a@example.test", confirmEmail: "a@example.test", emailVerified: true },
  ])("rejects incomplete, nonstring or actor/identity injected payload", async input => {
    const fixture = memoryStore();
    await expect(saveInvoiceEmailPair(17, input, fixture.store)).rejects.toThrow();
    expect(fixture.transaction).not.toHaveBeenCalled();
  });

  it("enforces 320 normalized character maximum (not raw surrounding whitespace)", () => {
    const atLimit = "a".repeat(64) + "@" + ["b".repeat(63), "c".repeat(63), "d".repeat(63), "e".repeat(61)].join(".") + ".co";
    expect(atLimit).toHaveLength(321);
    const valid320 = atLimit.slice(1);
    expect(normalizedInvoiceEmailSchema.parse("  " + valid320 + "  ")).toHaveLength(320);
    expect(() => normalizedInvoiceEmailSchema.parse(atLimit)).toThrow();
  });

  it("writes only invoiceEmail and rereads the same actor inside one transaction", async () => {
    const fixture = memoryStore();
    const identityBefore = JSON.stringify(fixture.identity);
    expect(await saveInvoiceEmailPair(17, validPair, fixture.store)).toEqual({
      success: true, email: "new@example.test", invoiceEmail: "new@example.test", effectiveInvoiceEmail: "new@example.test",
    });
    expect(fixture.calls).toEqual([["write", 17, { invoiceEmail: "new@example.test" }], ["read", 17]]);
    expect(fixture.transaction).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(fixture.identity)).toBe(identityBefore);
    expect(Object.keys(fixture.write.mock.calls[0][1])).toEqual(["invoiceEmail"]);
    expect(Object.isFrozen(fixture.write.mock.calls[0][1])).toBe(true);
  });

  it.each([0, -1, 1.2, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1])("rejects invalid actor %s before DB dispatch", async actorId => {
    const fixture = memoryStore();
    await expect(saveInvoiceEmailPair(actorId, validPair, fixture.store)).rejects.toThrow();
    expect(fixture.transaction).not.toHaveBeenCalled();
  });

  it.each([null, { id: 18, invoiceEmail: "new@example.test" }, { id: 17, invoiceEmail: "wrong@example.test" }])("fails closed if returning row is absent/foreign/mismatched", async returned => {
    const fixture = memoryStore();
    fixture.write.mockResolvedValueOnce(returned as never);
    await expect(saveInvoiceEmailPair(17, validPair, fixture.store)).rejects.toThrow();
    expect(fixture.read).not.toHaveBeenCalled();
    expect(fixture.row().invoiceEmail).toBe("previous@example.test");
  });

  it.each([null, { id: 18, invoiceEmail: "new@example.test" }, { id: 17, invoiceEmail: "stale@example.test" }])("rolls back in memory if same-actor reread is absent/foreign/stale", async reread => {
    const fixture = memoryStore();
    fixture.read.mockResolvedValueOnce(reread as never);
    await expect(saveInvoiceEmailPair(17, validPair, fixture.store)).rejects.toThrow();
    expect(fixture.row().invoiceEmail).toBe("previous@example.test");
  });

  it("propagates DB unavailable/schema unavailable, read and commit errors instead of success", async () => {
    const fixture = memoryStore();
    fixture.transaction.mockRejectedValueOnce(new Error("fixture DB unavailable"));
    await expect(saveInvoiceEmailPair(17, validPair, fixture.store)).rejects.toThrow("fixture DB unavailable");
    expect(fixture.write).not.toHaveBeenCalled();
    fixture.read.mockRejectedValueOnce(new Error("fixture read failed"));
    await expect(saveInvoiceEmailPair(17, validPair, fixture.store)).rejects.toThrow("fixture read failed");
    expect(fixture.row().invoiceEmail).toBe("previous@example.test");
    const commitFailure: InvoiceEmailStore = { transaction: async work => {
      await work({ writeInvoiceEmail: fixture.write, readInvoiceEmail: fixture.read });
      throw new Error("fixture commit failed");
    } };
    await expect(saveInvoiceEmailPair(17, validPair, commitFailure)).rejects.toThrow("fixture commit failed");
  });

  it("has no implicit/global persistence fallback", async () => {
    await expect(saveInvoiceEmailPair(17, validPair, undefined as never)).rejects.toThrow();
  });

  it("single-field legacy compatibility has the exact same nonidentity semantics", async () => {
    const fixture = memoryStore();
    const result = await saveLegacyInvoiceEmail(17, { email: " NEW@Example.test " }, fixture.store);
    expect(result.invoiceEmail).toBe("new@example.test");
    expect(fixture.calls).toEqual([["write", 17, { invoiceEmail: "new@example.test" }], ["read", 17]]);
    expect(fixture.identity.email).toBe("identity@example.test");
    expect(fixture.identity.emailVerified).toBe(false);
  });

  it("same delivery address does not perform identity uniqueness checks or grant admin rights", async () => {
    const first = memoryStore();
    const second = memoryStore();
    await saveInvoiceEmailPair(17, validPair, first.store);
    await saveInvoiceEmailPair(18, validPair, second.store);
    expect(first.row().invoiceEmail).toBe(second.row().invoiceEmail);
    expect(first.identity.role).toBe("user");
    expect(second.identity.permissions).toEqual(["fixture-read"]);
  });

  it("new defaults prefer invoiceEmail and use legacy identity strictly as delivery fallback", () => {
    expect(effectiveInvoiceEmail({ invoiceEmail: "NEW@example.test", email: "identity@example.test" })).toBe("new@example.test");
    expect(effectiveInvoiceEmail({ invoiceEmail: null, email: "IDENTITY@example.test" })).toBe("identity@example.test");
    expect(effectiveInvoiceEmail({ invoiceEmail: null, email: null })).toBeNull();
  });

  it("absent projection or corrupt explicit invoice address does not silently use identity", () => {
    expect(() => effectiveInvoiceEmail({ email: "identity@example.test" } as never)).toThrow();
    expect(() => effectiveInvoiceEmail({ invoiceEmail: "", email: "identity@example.test" })).toThrow();
    expect(() => effectiveInvoiceEmail({ invoiceEmail: "bad", email: "identity@example.test" })).toThrow();
  });

  it("pure new-default computation never mutates frozen invoice/mall/sea fixtures", () => {
    const frozen = Object.freeze({ invoice: Object.freeze({ buyerEmail: "old@example.test" }),
      mall: Object.freeze({ invoiceSnapshot: Object.freeze({ email: "old@example.test" }) }),
      sea: Object.freeze({ reservation: Object.freeze({ buyerEmail: "old@example.test" }) }) });
    const before = JSON.stringify(frozen);
    effectiveInvoiceEmail({ invoiceEmail: "new@example.test", email: "identity@example.test" });
    expect(JSON.stringify(frozen)).toBe(before);
  });

  it("helper has no schema/DB/session/mail/OTP imports or identity-write assignment", () => {
    const source = readFileSync(new URL("./services/v414InvoiceEmail.ts", import.meta.url), "utf8");
    expect(Array.from(source.matchAll(/^import .* from ["'](.*)["'];/gm)).map(match => match[1])).toEqual(["zod"]);
    expect(source).not.toMatch(/sendEmail\(|randomBytes\(|updateUserProfile\(|getDb\(|emailVerified\s*:/);
  });
});
