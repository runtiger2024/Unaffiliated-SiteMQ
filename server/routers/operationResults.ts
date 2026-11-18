import { z } from 'zod';
import { protectedProcedure,router } from '../_core/trpc';
import { operationKeySchema } from '../../shared/packageSupplement';
import { getOperationResult } from '../services/operationReceipts';
export const operationResultsRouter=router({get:protectedProcedure.input(z.object({kind:z.enum(['package_create','package_batch_create','package_update','package_claim_info','mall_checkout','shipment_create']),key:operationKeySchema,packageId:z.number().int().positive().optional()}).strict()).query(({ctx,input})=>getOperationResult(ctx.user.id,input))});
