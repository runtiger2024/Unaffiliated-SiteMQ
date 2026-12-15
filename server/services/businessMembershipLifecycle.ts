import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { MembershipActor } from "./businessMembership";
import {
  stableMembershipJson,
  type MembershipApplication,
} from "../../shared/businessMembership";
import {
  lifecycleListSchema,
  disableMembershipSchema,
  requestMembershipRefundSchema,
  reviewMembershipRefundSchema,
  recordMembershipBankEvidenceSchema,
  completeMembershipRefundSchema,
  type MembershipLifecycleReceipt,
  type MembershipLifecycleList,
  type MembershipLifecycleState,
  type MembershipRefund,
} from "../../shared/businessMembershipLifecycle";
import type { z } from "zod";
type Tx = Pick<NodePgDatabase<any>, "execute">;
type Transaction = <T>(
  actor: MembershipActor,
  work: (tx: Tx) => Promise<T>
) => Promise<T>;
const hash = (v: unknown) =>
  createHash("sha256").update(stableMembershipJson(v)).digest("hex");
const bankHash = (v: string) =>
  hash(v.normalize("NFKC").toUpperCase().replace(/\s+/g, ""));
const parse = (v: any) => (typeof v === "string" ? JSON.parse(v) : v);
const rows = async (tx: Tx, q: ReturnType<typeof sql>) =>
  (await tx.execute(q)).rows as any[];
const fail = (
  message: string,
  code:
    | "CONFLICT"
    | "FORBIDDEN"
    | "PRECONDITION_FAILED"
    | "NOT_FOUND" = "PRECONDITION_FAILED"
): never => {
  throw new TRPCError({ code, message });
};
export function createMembershipLifecycleOperations(
  transaction: Transaction,
  clock?: () => Date
) {
  const now = async (tx: Tx) =>
    clock
      ? clock().toISOString()
      : new Date(
          (await rows(tx, sql`SELECT clock_timestamp() AS at`))[0].at
        ).toISOString();
  async function app(tx: Tx, id: string) {
    const r = (
      await rows(
        tx,
        sql`SELECT dto FROM business_membership_applications WHERE id=${id}::uuid FOR UPDATE`
      )
    )[0];
    if (!r) fail("MEMBERSHIP_APPLICATION_NOT_FOUND", "NOT_FOUND");
    return parse(r.dto) as MembershipApplication;
  }
  async function refund(tx: Tx, id: string) {
    const r = (
      await rows(
        tx,
        sql`SELECT dto FROM business_membership_refunds WHERE id=${id}::uuid FOR UPDATE`
      )
    )[0];
    if (!r) fail("MEMBERSHIP_REFUND_NOT_FOUND", "NOT_FOUND");
    return parse(r.dto) as MembershipRefund;
  }
  async function saveApp(tx: Tx, a: MembershipApplication, version: number) {
    const r = await rows(
      tx,
      sql`UPDATE business_membership_applications SET version=${a.version},status=${a.status},dto=${JSON.stringify(a)}::jsonb WHERE id=${a.id}::uuid AND version=${version} RETURNING id`
    );
    if (r.length !== 1) fail("MEMBERSHIP_VERSION_CONFLICT", "CONFLICT");
  }
  async function saveRefund(tx: Tx, r: MembershipRefund, version: number) {
    const changed = await rows(
      tx,
      sql`UPDATE business_membership_refunds SET version=${r.version},state=${r.state},dto=${JSON.stringify(r)}::jsonb WHERE id=${r.id}::uuid AND version=${version} RETURNING id`
    );
    if (changed.length !== 1)
      fail("MEMBERSHIP_REFUND_VERSION_CONFLICT", "CONFLICT");
  }
  async function previous(
    tx: Tx,
    actor: MembershipActor,
    kind: MembershipLifecycleReceipt["kind"],
    input: { operationKey: string }
  ) {
    const r = (
      await rows(
        tx,
        sql`SELECT request_hash,dto FROM business_membership_receipts WHERE actor_id=${actor.id} AND kind=${kind} AND operation_key=${input.operationKey}`
      )
    )[0];
    if (!r) return null;
    if (r.request_hash !== hash(input))
      fail("MEMBERSHIP_IDEMPOTENCY_CONFLICT", "CONFLICT");
    return parse(r.dto) as MembershipLifecycleReceipt;
  }
  async function receipt(
    tx: Tx,
    actor: MembershipActor,
    kind: MembershipLifecycleReceipt["kind"],
    input: { operationKey: string },
    result: MembershipLifecycleReceipt["result"],
    state: "CONFIRMED" | "UNKNOWN" = "CONFIRMED"
  ) {
    const dto: MembershipLifecycleReceipt = {
      state,
      kind,
      operationKey: input.operationKey,
      canRetry: false,
      result,
    };
    await tx.execute(
      sql`INSERT INTO business_membership_receipts(actor_id,kind,operation_key,request_hash,dto) VALUES(${actor.id},${kind},${input.operationKey},${hash(input)},${JSON.stringify(dto)}::jsonb)`
    );
    return dto;
  }
  async function audit(
    tx: Tx,
    actor: MembershipActor,
    a: MembershipApplication,
    kind: string,
    key: string,
    detail: unknown
  ) {
    await tx.execute(
      sql`INSERT INTO business_membership_lifecycle_audit(actor_id,application_id,kind,operation_key,dto) VALUES(${actor.id},${a.id}::uuid,${kind},${key},${JSON.stringify({ applicationVersion: a.version, configRevision: a.snapshot.revision, startsAt: a.startsAt, endsAt: a.endsAt, detail })}::jsonb)`
    );
  }
  function state(
    a: MembershipApplication,
    at: string
  ): MembershipLifecycleState {
    if (a.status === "DISABLED") return "DISABLED";
    if (a.status === "APPROVED" && a.startsAt && a.endsAt && a.review) {
      if (at >= a.endsAt) return "EXPIRED";
      if (a.startsAt <= at)
        return Date.parse(a.endsAt) - Date.parse(at) <= 30 * 86400000
          ? "EXPIRING"
          : "ACTIVE";
    }
    return "PENDING";
  }
  const operations = {
    adminLifecycle: (
      actor: MembershipActor,
      raw: z.input<typeof lifecycleListSchema> = {}
    ) => {
      const input = lifecycleListSchema.parse(raw);
      return transaction({ ...actor, admin: true }, async tx => {
        const at = await now(tx),
          search = input.search.toLowerCase();
        const all = (
          await rows(
            tx,
            sql`SELECT a.dto,r.dto AS refund FROM business_membership_applications a LEFT JOIN business_membership_refunds r ON r.application_id=a.id ORDER BY a.created_at DESC,a.id DESC`
          )
        )
          .map(r => ({
            application: parse(r.dto) as MembershipApplication,
            refund: r.refund ? (parse(r.refund) as MembershipRefund) : null,
          }))
          .map(r => ({ ...r, state: state(r.application, at) }))
          .filter(
            r =>
              (input.state === "ALL" || input.state === r.state) &&
              (!search ||
                [
                  String(r.application.accountId),
                  r.application.id,
                  r.application.snapshot.revision ?? "",
                ].some(v => v.toLowerCase().includes(search)))
          );
        return {
          serverNow: at,
          expiringDays: 30,
          periodRule: "START_INCLUSIVE_END_EXCLUSIVE",
          total: all.length,
          offset: input.offset,
          limit: input.limit,
          items: all.slice(input.offset, input.offset + input.limit),
        } satisfies MembershipLifecycleList;
      });
    },
    disable: (
      actor: MembershipActor,
      raw: z.input<typeof disableMembershipSchema>
    ) => {
      const input = disableMembershipSchema.parse(raw);
      return transaction({ ...actor, admin: true }, async tx => {
        const old = await previous(tx, actor, "DISABLE", input);
        if (old) return old;
        const a = await app(tx, input.applicationId);
        if (a.version !== input.expectedVersion || a.status !== "APPROVED")
          fail("MEMBERSHIP_DISABLE_CAS_CONFLICT", "CONFLICT");
        a.status = "DISABLED";
        a.version++;
        await saveApp(tx, a, input.expectedVersion);
        await audit(tx, actor, a, "DISABLE", input.operationKey, {
          reason: input.reason,
          at: await now(tx),
        });
        return receipt(tx, actor, "DISABLE", input, { application: a });
      });
    },
    requestRefund: (
      actor: MembershipActor,
      raw: z.input<typeof requestMembershipRefundSchema>
    ) => {
      const input = requestMembershipRefundSchema.parse(raw);
      return transaction(actor, async tx => {
        const old = await previous(tx, actor, "REFUND_REQUEST", input);
        if (old) return old;
        const a = await app(tx, input.applicationId);
        if (!actor.admin && a.accountId !== actor.id)
          fail("MEMBERSHIP_OWNER_REQUIRED", "FORBIDDEN");
        if (
          a.version !== input.expectedVersion ||
          !["APPROVED", "DISABLED"].includes(a.status)
        )
          fail("MEMBERSHIP_REFUND_CAS_CONFLICT", "CONFLICT");
        const c = (
          await rows(
            tx,
            sql`SELECT bank_reference_hash,amount_cents,admin_id FROM business_membership_bank_claims WHERE application_id=${a.id}::uuid`
          )
        )[0];
        if (
          !a.startsAt ||
          !a.endsAt ||
          !a.review ||
          !a.proof ||
          a.proof.state !== "READY" ||
          !c ||
          c.bank_reference_hash !== bankHash(a.review.bankReference) ||
          Number(c.amount_cents) !== a.snapshot.annualFeeCents ||
          Number(c.admin_id) !== a.review.adminId ||
          a.review.confirmedAmountCents !== a.snapshot.annualFeeCents ||
          a.proof.amountCents !== a.snapshot.annualFeeCents ||
          !a.snapshot.annualFeeCents
        )
          fail("MEMBERSHIP_ORIGINAL_BANK_AUTHORITY_REQUIRED");
        if (
          (
            await rows(
              tx,
              sql`SELECT id FROM business_membership_refunds WHERE application_id=${a.id}::uuid`
            )
          ).length
        )
          fail("MEMBERSHIP_REFUND_ALREADY_REQUESTED", "CONFLICT");
        const r: MembershipRefund = {
          id: randomUUID(),
          version: 1,
          applicationId: a.id,
          accountId: a.accountId,
          state: "REQUESTED",
          amountCents: a.snapshot.annualFeeCents!,
          source: {
            kind: "ORIGINAL_MANUAL_BANK",
            bankReference: a.review!.bankReference,
            accountLast5: a.proof!.accountLast5,
            configRevision: a.snapshot.revision,
            startsAt: a.startsAt!,
            endsAt: a.endsAt!,
          },
          requestedBy: actor.id,
          requestedAt: await now(tx),
          reason: input.reason,
          evidenceReference: input.evidenceReference,
          review: null,
          completionOperation: null,
          completion: null,
        };
        await tx.execute(
          sql`INSERT INTO business_membership_refunds(id,application_id,owner_id,version,state,dto) VALUES(${r.id}::uuid,${a.id}::uuid,${a.accountId},${r.version},${r.state},${JSON.stringify(r)}::jsonb)`
        );
        await audit(tx, actor, a, "REFUND_REQUEST", input.operationKey, {
          refund: r,
        });
        return receipt(tx, actor, "REFUND_REQUEST", input, { refund: r });
      });
    },
    reviewRefund: (
      actor: MembershipActor,
      raw: z.input<typeof reviewMembershipRefundSchema>
    ) => {
      const input = reviewMembershipRefundSchema.parse(raw);
      return transaction({ ...actor, admin: true }, async tx => {
        const old = await previous(tx, actor, "REFUND_REVIEW", input);
        if (old) return old;
        const r = await refund(tx, input.refundId);
        if (r.version !== input.expectedVersion || r.state !== "REQUESTED")
          fail("MEMBERSHIP_REFUND_REVIEW_CAS_CONFLICT", "CONFLICT");
        r.state = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";
        r.review = {
          adminId: actor.id,
          at: await now(tx),
          decision: input.decision,
          reason: input.reason,
        };
        r.version++;
        await saveRefund(tx, r, input.expectedVersion);
        const a = await app(tx, r.applicationId);
        await audit(tx, actor, a, "REFUND_REVIEW", input.operationKey, {
          refund: r,
        });
        return receipt(tx, actor, "REFUND_REVIEW", input, { refund: r });
      });
    },
    recordRefundBankEvidence: (
      actor: MembershipActor,
      raw: z.input<typeof recordMembershipBankEvidenceSchema>
    ) => {
      const input = recordMembershipBankEvidenceSchema.parse(raw);
      return transaction({ ...actor, admin: true }, async tx => {
        const old = await previous(tx, actor, "BANK_EVIDENCE", input);
        if (old) return old;
        const r = await refund(tx, input.refundId);
        if (
          r.state !== "APPROVED" ||
          r.amountCents !== input.amountCents ||
          r.source.accountLast5 !== input.accountLast5 ||
          bankHash(r.source.bankReference) !==
            bankHash(input.originalBankReference) ||
          Date.parse(input.settledAt) > Date.parse(await now(tx)) ||
          Date.parse(input.settledAt) < Date.parse(r.review!.at)
        )
          fail("MEMBERSHIP_REFUND_EXACT_BANK_EVIDENCE_REQUIRED");
        const key = bankHash(input.bankReference);
        if (
          key === bankHash(r.source.bankReference) ||
          (
            await rows(
              tx,
              sql`SELECT application_id FROM business_membership_bank_claims WHERE bank_reference_hash=${key}`
            )
          ).length ||
          (
            await rows(
              tx,
              sql`SELECT refund_id FROM business_membership_refund_bank_evidence WHERE bank_reference_hash=${key} OR refund_id=${r.id}::uuid`
            )
          ).length
        )
          fail("MEMBERSHIP_BANK_RECEIPT_ALREADY_USED", "CONFLICT");
        await tx.execute(
          sql`INSERT INTO business_membership_refund_bank_evidence(bank_reference_hash,refund_id,admin_id,dto) VALUES(${key},${r.id}::uuid,${actor.id},${JSON.stringify(input)}::jsonb)`
        );
        const a = await app(tx, r.applicationId);
        await audit(tx, actor, a, "BANK_EVIDENCE", input.operationKey, {
          ...input,
          recordedAt: await now(tx),
        });
        return receipt(tx, actor, "BANK_EVIDENCE", input, { refund: r });
      });
    },
    completeRefund: (
      actor: MembershipActor,
      raw: z.input<typeof completeMembershipRefundSchema>
    ) => {
      const input = completeMembershipRefundSchema.parse(raw);
      return transaction({ ...actor, admin: true }, async tx => {
        const old = await previous(tx, actor, "REFUND_COMPLETE", input);
        if (old?.state === "CONFIRMED") return old;
        const r = await refund(tx, input.refundId);
        if (!old) {
          if (
            r.version !== input.expectedVersion ||
            r.state !== "APPROVED" ||
            r.completionOperation
          )
            fail("MEMBERSHIP_REFUND_COMPLETE_CAS_CONFLICT", "CONFLICT");
          r.completionOperation = {
            actorId: actor.id,
            operationKey: input.operationKey,
            bankReference: input.bankReference,
            expectedVersion: input.expectedVersion,
          };
          const v = r.version;
          r.version++;
          await saveRefund(tx, r, v);
          await receipt(
            tx,
            actor,
            "REFUND_COMPLETE",
            input,
            { refund: r },
            "UNKNOWN"
          );
          await audit(
            tx,
            actor,
            await app(tx, r.applicationId),
            "REFUND_INTENT",
            input.operationKey,
            {
              refundId: r.id,
              bankReference: input.bankReference,
              authority: "PENDING_ORIGINAL_BANK_EVIDENCE",
            }
          );
        } else if (
          r.completionOperation?.actorId !== actor.id ||
          r.completionOperation?.operationKey !== input.operationKey
        )
          fail("MEMBERSHIP_REFUND_OPERATION_CHANGED", "CONFLICT");
        const evidence = (
          await rows(
            tx,
            sql`SELECT admin_id,dto FROM business_membership_refund_bank_evidence WHERE refund_id=${r.id}::uuid AND bank_reference_hash=${bankHash(input.bankReference)}`
          )
        )[0];
        if (!evidence)
          return {
            state: "UNKNOWN",
            kind: "REFUND_COMPLETE",
            operationKey: input.operationKey,
            canRetry: false,
            result: { refund: r },
          } satisfies MembershipLifecycleReceipt;
        const e = recordMembershipBankEvidenceSchema.parse(parse(evidence.dto));
        if (
          e.amountCents !== r.amountCents ||
          bankHash(e.originalBankReference) !==
            bankHash(r.source.bankReference) ||
          e.accountLast5 !== r.source.accountLast5 ||
          r.state !== "APPROVED"
        )
          fail("MEMBERSHIP_REFUND_EVIDENCE_MISMATCH");
        const a = await app(tx, r.applicationId);
        if (
          !["APPROVED", "DISABLED"].includes(a.status) ||
          a.startsAt !== r.source.startsAt ||
          a.endsAt !== r.source.endsAt ||
          a.snapshot.revision !== r.source.configRevision
        )
          fail("MEMBERSHIP_REFUND_SOURCE_CHANGED", "CONFLICT");
        if (a.status === "APPROVED") {
          const v = a.version;
          a.version++;
          a.status = "DISABLED";
          await saveApp(tx, a, v);
        }
        const v = r.version;
        r.version++;
        r.state = "COMPLETED";
        r.completion = {
          bankReference: e.bankReference,
          statementSha256: e.statementSha256,
          settledAt: e.settledAt,
          confirmedAt: await now(tx),
          adminId: Number(evidence.admin_id),
        };
        await saveRefund(tx, r, v);
        await audit(tx, actor, a, "REFUND_COMPLETE", input.operationKey, {
          refund: r,
        });
        const dto: MembershipLifecycleReceipt = {
          state: "CONFIRMED",
          kind: "REFUND_COMPLETE",
          operationKey: input.operationKey,
          canRetry: false,
          result: { application: a, refund: r },
        };
        await tx.execute(
          sql`UPDATE business_membership_receipts SET dto=${JSON.stringify(dto)}::jsonb WHERE actor_id=${actor.id} AND kind='REFUND_COMPLETE' AND operation_key=${input.operationKey}`
        );
        return dto;
      });
    },
    lifecycleReceipt: (
      actor: MembershipActor,
      kind: MembershipLifecycleReceipt["kind"],
      operationKey: string
    ) =>
      transaction(
        kind === "REFUND_REQUEST" ? actor : { ...actor, admin: true },
        async tx => {
          const r = (
            await rows(
              tx,
              sql`SELECT dto FROM business_membership_receipts WHERE actor_id=${actor.id} AND kind=${kind} AND operation_key=${operationKey}`
            )
          )[0];
          return r
            ? (parse(r.dto) as MembershipLifecycleReceipt)
            : ({
                state: "UNKNOWN",
                kind,
                operationKey,
                canRetry: false,
              } satisfies MembershipLifecycleReceipt);
        }
      ),
  };
  return {
    ...operations,
    reconcileRefund: async (actor: MembershipActor, operationKey: string) => {
      const original = await operations.lifecycleReceipt(
        actor,
        "REFUND_COMPLETE",
        operationKey
      );
      if (original.state === "CONFIRMED") return original;
      const op = original.result?.refund?.completionOperation;
      if (!op || op.actorId !== actor.id || op.operationKey !== operationKey)
        return original;
      return operations.completeRefund(actor, {
        operationKey,
        refundId: original.result!.refund!.id,
        expectedVersion: op.expectedVersion,
        bankReference: op.bankReference,
      });
    },
  };
}
