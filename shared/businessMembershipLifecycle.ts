import { z } from "zod";
import { operationKey, type MembershipApplication } from "./businessMembership";
const int = (min = 0) => z.number().int().min(min).max(Number.MAX_SAFE_INTEGER);
const reason = z.string().trim().min(8).max(2000);
const reference = z.string().trim().min(8).max(128);
export const lifecycleListSchema = z
  .object({
    search: z.string().trim().max(100).default(""),
    state: z
      .enum(["ALL", "ACTIVE", "EXPIRING", "EXPIRED", "DISABLED", "PENDING"])
      .default("ALL"),
    offset: int().max(100000).default(0),
    limit: int(1).max(100).default(25),
  })
  .strict();
export const disableMembershipSchema = z
  .object({
    operationKey,
    applicationId: z.string().uuid(),
    expectedVersion: int(1),
    reason,
  })
  .strict();
export const requestMembershipRefundSchema = z
  .object({
    operationKey,
    applicationId: z.string().uuid(),
    expectedVersion: int(1),
    reason,
    evidenceReference: reference,
  })
  .strict();
export const reviewMembershipRefundSchema = z
  .object({
    operationKey,
    refundId: z.string().uuid(),
    expectedVersion: int(1),
    decision: z.enum(["APPROVE", "REJECT"]),
    reason,
  })
  .strict();
export const recordMembershipBankEvidenceSchema = z
  .object({
    operationKey,
    refundId: z.string().uuid(),
    bankReference: reference,
    originalBankReference: reference,
    amountCents: int(1),
    accountLast5: z.string().regex(/^\d{5}$/),
    statementSha256: z.string().regex(/^[a-f0-9]{64}$/),
    settledAt: z.string().datetime({ offset: true }),
    reason,
  })
  .strict();
export const completeMembershipRefundSchema = z
  .object({
    operationKey,
    refundId: z.string().uuid(),
    expectedVersion: int(1),
    bankReference: reference,
  })
  .strict();
export type MembershipLifecycleState =
  | "ACTIVE"
  | "EXPIRING"
  | "EXPIRED"
  | "DISABLED"
  | "PENDING";
export type MembershipRefund = {
  id: string;
  version: number;
  applicationId: string;
  accountId: number;
  state: "REQUESTED" | "APPROVED" | "REJECTED" | "COMPLETED";
  amountCents: number;
  source: {
    kind: "ORIGINAL_MANUAL_BANK";
    bankReference: string;
    accountLast5: string;
    configRevision: string | null;
    startsAt: string;
    endsAt: string;
  };
  requestedBy: number;
  requestedAt: string;
  reason: string;
  evidenceReference: string;
  review: null | {
    adminId: number;
    at: string;
    decision: "APPROVE" | "REJECT";
    reason: string;
  };
  completionOperation: null | {
    actorId: number;
    operationKey: string;
    bankReference: string;
    expectedVersion: number;
  };
  completion: null | {
    bankReference: string;
    statementSha256: string;
    settledAt: string;
    confirmedAt: string;
    adminId: number;
  };
};
export type MembershipLifecycleReceipt = {
  state: "CONFIRMED" | "UNKNOWN";
  kind:
    | "DISABLE"
    | "REFUND_REQUEST"
    | "REFUND_REVIEW"
    | "BANK_EVIDENCE"
    | "REFUND_COMPLETE";
  operationKey: string;
  canRetry: false;
  result?: { application?: MembershipApplication; refund?: MembershipRefund };
};
export type MembershipLifecycleList = {
  serverNow: string;
  expiringDays: 30;
  periodRule: "START_INCLUSIVE_END_EXCLUSIVE";
  total: number;
  offset: number;
  limit: number;
  items: {
    application: MembershipApplication;
    state: MembershipLifecycleState;
    refund: MembershipRefund | null;
  }[];
};
export const membershipLifecycleKind = z.enum([
  "DISABLE",
  "REFUND_REQUEST",
  "REFUND_REVIEW",
  "BANK_EVIDENCE",
  "REFUND_COMPLETE",
]);
