import { z } from "zod";
import { router, protectedProcedure } from "../_core/trpc";
import {
  piggyCoinsTransaction,
  piggyCoinsQueryTx,
  piggyCoinsMutationTx,
  type PiggyCoinDb,
} from "../services/piggyCoins";
import { saveCoinRulesSchema } from "../services/piggyCoinsRules";
import { adminCoinAccountsSchema, adminCoinAccountSchema, adminCoinAdjustSchema } from "../services/piggyCoinsAdminAdjust";
const requestId = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9_:./-]+$/);
const month = z
  .string()
  .regex(/^\d{4}-(?:0[1-9]|1[0-2])$/)
  .optional();
const filter = z
  .object({
    month,
    type: z.enum(["income", "expense", "pending"]).optional(),
    limit: z.number().int().min(1).max(100).optional(),
  })
  .optional();
const evidence = z.string().trim().min(3).max(4000);
const submit = z.object({
  requestId,
  activityId: z.string().min(1).max(64),
  url: z.string().max(600).optional(),
  evidence: evidence.optional(),
  wordCount: z.number().int().min(0).max(100000).optional(),
  durationSeconds: z.number().int().min(0).max(86400).optional(),
});
/** DB injection is constructor-only for isolated callers, NEVER an input/client flag or global URL. */
export function createPiggyCoinsRouter(database?: PiggyCoinDb) {
  const query = (
    actorId: number,
    name: string,
    input: any = {},
    admin = false
  ) =>
    piggyCoinsTransaction(
      actorId,
      admin,
      tx => piggyCoinsQueryTx(tx, actorId, name, input),
      database
    );
  const mutate = (actorId: number, name: string, input: any, admin = false) =>
    piggyCoinsTransaction(
      actorId,
      admin,
      tx => piggyCoinsMutationTx(tx, actorId, name, input),
      database
    );
  return router({
    adminAccounts: protectedProcedure.input(adminCoinAccountsSchema).query(({ ctx, input }) => query(ctx.user.id, "adminAccounts", input, true)),
    adminAccount: protectedProcedure.input(adminCoinAccountSchema).query(({ ctx, input }) => query(ctx.user.id, "adminAccount", input, true)),
    adminAdjust: protectedProcedure.input(adminCoinAdjustSchema).mutation(({ ctx, input }) => mutate(ctx.user.id, "adminAdjust", input, true)),
    adminReferralSources: protectedProcedure.input(z.object({ month, status: z.enum(["PENDING", "AWARDED", "EXPIRED"]).optional(), limit: z.number().int().min(1).max(100).optional() }).strict().optional()).query(({ ctx, input }) => query(ctx.user.id, "adminReferralSources", input ?? {}, true)),
    activityAllocations: protectedProcedure.query(({ctx})=>query(ctx.user.id,"activityAllocations")),
    adminDailySources: protectedProcedure.input(z.object({userId:z.number().int().positive()}).strict()).query(({ctx,input})=>query(ctx.user.id,"adminDailySources",input,true)),
    adminAllocateActivity: protectedProcedure.input(z.object({requestId,userId:z.number().int().positive(),activityId:z.string().min(1).max(64),commitmentKey:z.string().min(8).max(60).regex(/^[A-Za-z0-9_:./-]+$/),basisReceiptId:z.string().uuid(),evidence}).strict()).mutation(({ctx,input})=>mutate(ctx.user.id,"adminAllocateActivity",input,true)),
    summary: protectedProcedure.query(({ ctx }) =>
      query(ctx.user.id, "summary")
    ),
    rules: protectedProcedure.query(({ ctx }) => query(ctx.user.id, "rules")),
    activities: protectedProcedure.query(({ ctx }) =>
      query(ctx.user.id, "activities")
    ),
    task: protectedProcedure
      .input(
        z
          .object({
            id: z.string().uuid().optional(),
            requestId: requestId.optional(),
            admin: z.boolean().optional(),
            activityId: z.literal("ambassador_launch").optional(),
            group: z.enum(["activities", "ambassador"]).optional(),
            status: z.enum(["PENDING", "ACTIVE", "COMPLETED", "REJECTED", "STOPPED"]).optional(),
            page: z.number().int().min(1).max(10000).optional(),
            pageSize: z.number().int().min(1).max(100).optional(),
          })
          .strict()
          .refine(v => v.admin === true || [v.group, v.status, v.page, v.pageSize].every(x => x === undefined), "Review filters require admin scope")
          .refine(v => !v.requestId || [v.id, v.activityId, v.group, v.status, v.page, v.pageSize].every(x => x === undefined), "Receipt lookup cannot include list filters")
          .refine(v => !(v.group === "activities" && v.activityId), "Conflicting activity group")
          .optional()
      )
      .query(({ ctx, input }) =>
        query(ctx.user.id, "task", input ?? {}, input?.admin === true)
      ),
    rewards: protectedProcedure
      .input(z.object({ month }).optional())
      .query(({ ctx, input }) => query(ctx.user.id, "rewards", input ?? {})),
    ledger: protectedProcedure
      .input(filter)
      .query(({ ctx, input }) => query(ctx.user.id, "ledger", input ?? {})),
    ranking: protectedProcedure
      .input(
        z
          .object({
            kind: z.enum(["wealth", "ambassador"]).optional(),
            period: z.enum(["all", "month", "week"]).optional(),
            month,
            week: z.string().regex(/^(?:20|21)\d{2}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/).optional(),
            page: z.number().int().min(1).max(10000).optional(),
            pageSize: z.number().int().min(1).max(10).optional(),
          })
          .optional()
      )
      .query(({ ctx, input }) => query(ctx.user.id, "ranking", input ?? {})),
    shop: protectedProcedure.query(({ ctx }) => query(ctx.user.id, "shop")),
    inventory: protectedProcedure.query(({ ctx }) =>
      query(ctx.user.id, "inventory")
    ),
    referralProfile: protectedProcedure.query(({ ctx }) =>
      query(ctx.user.id, "referralProfile")
    ),
    submit: protectedProcedure
      .input(submit)
      .mutation(({ ctx, input }) => mutate(ctx.user.id, "submit", input)),
    bind: protectedProcedure
      .input(
        z
          .object({
            requestId,
            code: z.string().min(1).max(32).optional(),
            phrase: z
              .string()
              .regex(/^[A-Za-z0-9_-]{3,32}$/)
              .optional(),
          })
          .refine(
            v => !!v.code !== !!v.phrase,
            "exactly one code or phrase required"
          )
      )
      .mutation(({ ctx, input }) => mutate(ctx.user.id, "bind", input)),
    applyAmbassador: protectedProcedure
      .input(
        z.object({
          requestId,
          phrase: z.string().regex(/^[A-Za-z0-9_-]{3,32}$/),
          url: z.string().max(600),
          wordCount: z.number().int().min(0).max(100000).optional(),
          durationSeconds: z.number().int().min(0).max(86400).optional(),
          evidence: evidence.optional(),
        })
      )
      .mutation(({ ctx, input }) =>
        mutate(ctx.user.id, "applyAmbassador", input)
      ),
    redeem: protectedProcedure
      .input(z.object({ requestId, itemId: z.string().min(2).max(64) }))
      .mutation(({ ctx, input }) => mutate(ctx.user.id, "redeem", input)),
    useItem: protectedProcedure
      .input(
        z.object({
          requestId,
          inventoryId: z.string().uuid(),
          orderKind: z.enum(["shipment", "mall"]),
          orderId: z.number().int().positive(),
        })
      )
      .mutation(({ ctx, input }) => mutate(ctx.user.id, "useItem", input)),
    adminReview: protectedProcedure
      .input(
        z.object({
          requestId,
          submissionId: z.string().uuid(),
          decision: z.enum(["APPROVE", "REJECT", "DELETED"]),
          evidence,
        }).strict()
      )
      .mutation(({ ctx, input }) =>
        mutate(ctx.user.id, "adminReview", input, true)
      ),
    adminVerifyDue: protectedProcedure
      .input(
        z.object({
          requestId,
          submissionId: z.string().uuid(),
          valid: z.boolean(),
          evidence,
        }).strict()
      )
      .mutation(({ ctx, input }) =>
        mutate(ctx.user.id, "adminVerifyDue", input, true)
      ),
    adminSaveRules: protectedProcedure
      .input(saveCoinRulesSchema)
      .mutation(({ ctx, input }) =>
        mutate(ctx.user.id, "adminSaveRules", input, true)
      ),
    // Intentionally no awardReferral public/protected procedure; trusted canonical bridge only.
  });
}
export const piggyCoinsRouter = createPiggyCoinsRouter();
