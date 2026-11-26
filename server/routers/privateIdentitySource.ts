import {z} from 'zod';
import {TRPCError} from '@trpc/server';
import {protectedProcedure,router} from '../_core/trpc';
import {privacyKey} from '../../shared/privateVerification';
import {manualIdentityInput,type createPrivateManualIdentityRegistry} from '../services/privateManualIdentity';
export function createPrivateIdentitySourceRouter(registry:ReturnType<typeof createPrivateManualIdentityRegistry>){
 const admin=(user:{id:number;role:string})=>{if(user.role!=='admin')throw new TRPCError({code:'FORBIDDEN'});return user.id;};
 return router({adminRecordManualSource:protectedProcedure.input(manualIdentityInput).mutation(({ctx,input})=>registry.capture(admin(ctx.user),input)),adminGetManualSourceReceipt:protectedProcedure.input(z.object({operationKey:privacyKey}).strict()).query(({ctx,input})=>registry.receipt(admin(ctx.user),input.operationKey))});
}
