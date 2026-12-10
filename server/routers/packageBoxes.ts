import { z } from 'zod';
import { TRPCError } from '@trpc/server';
import { protectedProcedure, router } from '../_core/trpc';
import { listPackageBoxes, getPackageBoxesSummary, getPackageById, getUserAdminRoles } from '../db';
import { ENV } from '../_core/env';
import {
  boxMeasurementCreateInput, boxMeasurementUpdateInput, boxMeasurementDeleteInput,
  createBoxMeasurements, updateBoxMeasurement, deleteBoxMeasurement,
} from '../services/pkg-box-1130-measurements';
export { assertBoxBelongsToPackage } from '../services/pkg-box-1130-measurements';
import { canEditBoxBillingCategory } from '../services/pkg-pricing-1210-selection';

async function assertCanReadPackageBoxes(user: { id: number; role: string; email?: string | null }, packageId: number) {
  const pkg = await getPackageById(packageId);
  if (!pkg) throw new TRPCError({ code: 'NOT_FOUND', message: '包裹不存在' });
  if (pkg.userId === user.id) return pkg;
  const admin = user.role === 'admin' || !!(user.email && user.email === ENV.adminEmail) || (await getUserAdminRoles(user.id)).length > 0;
  if (!admin) throw new TRPCError({ code: 'FORBIDDEN', message: '無權限查看此包裹分箱資料' });
  return pkg;
}
export const packageBoxesRouter = router({
  list: protectedProcedure.input(z.object({ packageId: z.number().int().positive() })).query(async ({ ctx, input }) => {
    await assertCanReadPackageBoxes(ctx.user, input.packageId);
    return listPackageBoxes(input.packageId);
  }),
  summary: protectedProcedure.input(z.object({ packageId: z.number().int().positive() })).query(async ({ ctx, input }) => {
    const pkg = await assertCanReadPackageBoxes(ctx.user, input.packageId);
    const canEditBillingCategory = await canEditBoxBillingCategory(ctx.user.id, pkg.warehouseId);
    return { ...(await getPackageBoxesSummary(input.packageId)), packageStatus: pkg.status, claimReviewStatus: pkg.claimReviewStatus, billingCategory: pkg.billingCategory, claimInfoRevision: pkg.claimInfoRevision, canEditBillingCategory };
  }),
  // Main packageBoxes paths are not registered in generic adminProcedure's module map.
  // Authentication here plus transaction-time actor/packages-or-scan + warehouse scope
  // in the dedicated service preserves full admins and authorized warehouse operators.
  create: protectedProcedure.input(boxMeasurementCreateInput).mutation(async ({ ctx, input }) => createBoxMeasurements(input, ctx.user)),
  update: protectedProcedure.input(boxMeasurementUpdateInput).mutation(async ({ ctx, input }) => {
    await updateBoxMeasurement(input, ctx.user);
    return { success: true };
  }),
  delete: protectedProcedure.input(boxMeasurementDeleteInput).mutation(async ({ ctx, input }) => {
    await deleteBoxMeasurement(input, ctx.user);
    return { success: true };
  }),
});
