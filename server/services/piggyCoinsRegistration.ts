import { sql } from "drizzle-orm";
import { piggyCoinsMutationTx } from "./piggyCoins";
import { readPiggyCoinRulesTx } from "./piggyCoinsRules";
/** Parent should call at the start of bindRewardReferralProfile's existing locked transaction,
 * before ANY legacy binding snapshots: if true return. Only future/new ordinary signup binds
 * are selected; old policies/relations fall through unchanged. No client credit payload is trusted.
 */
export async function tryBindPiggyCoinRegistrationTx(tx:any,customerId:number,ownerId:number):Promise<boolean>{
 const has=(await tx.execute(sql`SELECT to_regclass('piggy_coin_policy') AS policy`)).rows[0]?.policy;if(!has)return false;
 const policy=await readPiggyCoinRulesTx(tx);if(!policy.enabled||!policy.effectiveAt||Date.parse(policy.effectiveAt)>Date.now())return false;
 const u=(await tx.execute(sql`SELECT "referrerId","createdAt" FROM users WHERE id=${customerId} FOR UPDATE`)).rows[0];
 if(!u||u.referrerId||new Date(u.createdAt)<new Date(policy.effectiveAt))return false;
 const owner=(await tx.execute(sql`SELECT "memberNo","referralCode" FROM users WHERE id=${ownerId} AND "isActive"=true FOR SHARE`)).rows[0];
 const code=owner?.memberNo??owner?.referralCode;if(!code)return false;
 await piggyCoinsMutationTx(tx,customerId,"bind",{requestId:`registration:${customerId}`,code});return true;
}
