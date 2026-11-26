import { TRPCError } from '@trpc/server';
import { protectedProcedure } from '../_core/trpc';
import { getClientFeatureFlags } from './clientFeatureFlags';
import type { NewClientFeatureKey } from '../../shared/newClientFeatures';
export function newMemberFeatureProcedure(...keys: NewClientFeatureKey[]) {
  return protectedProcedure.use(async ({ next }) => {
    const flags = await getClientFeatureFlags();
    if (!keys.some(key => flags[key] === true)) throw new TRPCError({ code: 'FORBIDDEN', message: '此服務目前未開放' });
    return next();
  });
}
