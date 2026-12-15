import { TRPCError } from '@trpc/server';
import { eq } from 'drizzle-orm';
import { users } from '../../drizzle/schema';
import { ENV } from '../_core/env';
import type { Database } from './mallCore';

/** Session identity is necessary, but cached session roles are never write authority. */
export async function assertTransportProtectionAdmin(db: Pick<Database, 'select'>, userId: number): Promise<void> {
  const [actor] = await db.select({ id: users.id, role: users.role, email: users.email, isActive: users.isActive })
    .from(users).where(eq(users.id, userId)).for('share');
  if (!actor?.isActive || (actor.role !== 'admin' && !(ENV.adminEmail && actor.email === ENV.adminEmail))) {
    throw new TRPCError({ code: 'FORBIDDEN', message: '只有仍有效的管理員可設定運輸保障' });
  }
}
