import { sql } from "drizzle-orm";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { isNeutralGoldLevel } from "../../shared/legacyMemberLevel";
import { requireFullActor } from "./adminPermissionMatrix";
import { coinReceiptTx } from "./piggyCoinsFunding";

export const archiveUnusedGoldSchema = z.object({
  requestId: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  id: z.number().int().positive(),
  expectedUpdatedAt: z.string().datetime({ offset: true }),
}).strict();

/** Archive only a verified neutral GOLD tier; member codes and history remain intact. */
export async function archiveUnusedGoldTx(tx: any, actorId: number, raw: z.input<typeof archiveUnusedGoldSchema>) {
  const input = archiveUnusedGoldSchema.parse(raw);
  await requireFullActor(tx, actorId);
  return coinReceiptTx(tx, actorId, input.requestId, "memberLevel.archiveUnusedGold", input, async () => {
    const level = (await tx.execute(sql`SELECT * FROM member_levels WHERE id=${input.id} FOR UPDATE`)).rows[0];
    if (!level) throw new TRPCError({ code: "NOT_FOUND", message: "會員等級不存在" });
    if (!isNeutralGoldLevel(level)) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "會員等級仍有權益或已設為預設，無法封存" });
    if (new Date(level.updatedAt).getTime() !== Date.parse(input.expectedUpdatedAt)) {
      throw new TRPCError({ code: "CONFLICT", message: "會員等級已更新，請重新核對" });
    }
    const assignedCount = Number((await tx.execute(sql`SELECT count(*)::integer AS count FROM users WHERE level=${level.code}`)).rows[0].count);
    if (level.isActive) await tx.execute(sql`UPDATE member_levels SET "isActive"=false,"updatedAt"=now() WHERE id=${input.id}`);
    return { id: input.id, code: "GOLD", archived: true, assignedCount, memberCodesPreserved: true };
  });
}
