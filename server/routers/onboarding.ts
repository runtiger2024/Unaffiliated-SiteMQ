import { protectedProcedure,router } from '../_core/trpc';
import { onboardingUpdateInput } from '../../shared/memberOnboarding';
import { getMemberOnboarding,updateMemberOnboarding } from '../services/memberOnboarding';
export const onboardingRouter=router({get:protectedProcedure.query(({ctx})=>getMemberOnboarding(ctx.user.id)),update:protectedProcedure.input(onboardingUpdateInput).mutation(({ctx,input})=>updateMemberOnboarding(ctx.user.id,input))});
