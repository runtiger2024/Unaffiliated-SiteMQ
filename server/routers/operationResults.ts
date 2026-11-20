import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { operationKeySchema } from '../../shared/packageSupplement';
import { cartKeySubject, cartOperationKinds } from '../../shared/mall';
import { getOperationResult } from '../services/operationReceipts';

const inputSchema = z.object({
  kind: z.enum(['package_create', 'package_batch_create', 'package_update', 'package_claim_info', 'mall_checkout', 'shipment_create', ...cartOperationKinds]),
  key: operationKeySchema,
  packageId: z.number().int().positive().optional(),
  subjectId: z.number().int().positive().max(2147483647).optional(),
}).strict().superRefine((input, ctx) => {
  if (input.kind === 'mall_cart_add' || input.kind === 'mall_cart_update' || input.kind === 'mall_cart_remove') {
    if (input.packageId !== undefined || input.subjectId === undefined || cartKeySubject(input.kind, input.key) !== input.subjectId) {
      ctx.addIssue({ code: 'custom', message: '原購物車操作識別不一致' });
    }
  } else if (input.subjectId !== undefined) {
    ctx.addIssue({ code: 'custom', message: '原操作查詢資料無效' });
  }
});

export const operationResultsRouter = router({
  get: protectedProcedure.input(inputSchema).query(({ ctx, input }) => getOperationResult(ctx.user.id, input)),
});
