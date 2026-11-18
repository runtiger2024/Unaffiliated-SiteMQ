import { randomUUID } from "node:crypto";
import { and, asc, eq, or, sql } from "drizzle-orm";
import {
  activityLogs, adminRoleAssignments, appOAuthHandoffs, appPushDevices,
  appRefreshTokens, commentLikes, comments, emailOtps, linePushLogs,
  mallWishlistItems, memberOnboardingProgress, mallCartItems, noteLikes, notificationOutbox, notifications, recipients,
  referralRewards, shipments, transactions,
  userExternalIdentities, userNotes, users, wallets, type InsertUser,
} from "../../drizzle/schema";

export type AccountDeletionDb = Pick<NonNullable<Awaited<ReturnType<typeof import("../db").getDb>>>, "transaction">;

/**
 * Account deletion erases login/PII, not the historical identity token (users.id).
 * Each account keeps its own inactive tombstone: no shared sentinel, no userId=0
 * re-parenting, no completedBy rewrite, and no completed-write bypass switch.
 * Route authorization remains at the existing caller; this DB helper does not
 * invent an operator identity. Its audit identifies the subject, not an actor.
 */
export async function anonymizeAccountForDeletion(db: AccountDeletionDb, userId: number): Promise<void> {
  if (!Number.isSafeInteger(userId) || userId <= 0) throw new Error("ACCOUNT_DELETION_USER_INVALID");
  await db.transaction(async tx => {
    // Serialize account deletion without blocking completion's FK KEY SHARE
    // while that service holds a shipment lock. We never delete the parent key.
    const [before] = await tx.select().from(users).where(eq(users.id, userId)).for("no key update");
    if (!before) return;
    // Repeated requests must not erase/bump/audit twice. These two fields are our
    // deletion marker; ordinary inactive accounts are still fully anonymized.
    if (!before.isActive && before.loginMethod === "deleted" && before.openId.startsWith("deleted:")) return;

    // Completion/status services lock shipment before packages. Match that order
    // and retain every first-actor/time/key and business/financial receipt field.
    // Actor-only references include STAFF who completed somebody else's shipment.
    const affected = await tx.select().from(shipments)
      .where(or(eq(shipments.userId, userId), eq(shipments.completedBy, userId)))
      .orderBy(asc(shipments.id)).for("update");
    const now = new Date();
    for (const row of affected) {
      if (!Number.isSafeInteger(row.revision) || row.revision < 1 || row.revision >= 2147483647) {
        throw new Error("ACCOUNT_DELETION_SHIPMENT_REVISION_INVALID");
      }
      const [after] = await tx.update(shipments)
        .set({ revision: row.revision + 1, updatedAt: now })
        .where(and(eq(shipments.id, row.id), eq(shipments.revision, row.revision)))
        .returning({ id: shipments.id, revision: shipments.revision });
      if (!after) throw new Error("ACCOUNT_DELETION_SHIPMENT_REVISION_CONFLICT");
      // Operational privacy audit is not a logistics event: adding a same-status
      // timeline event could replace an incomplete shipment's occurredAt.
      await tx.insert(activityLogs).values({
        action: "SHIPMENT_ACCOUNT_ANONYMIZED", targetId: String(row.id),
        userId, userEmail: "", createdAt: now,
        details: JSON.stringify({ subjectUserId: userId, ownerAnonymized: row.userId === userId,
          completionActorAnonymized: row.completedBy === userId,
          identityPolicy: "RETAIN_ANONYMIZED_ID", previousRevision: row.revision,
          revision: after.revision }),
      });
    }

    // Preserve deletion's privacy cleanup in BOTH entry points. An inactive row
    // is no substitute for revoking sessions, handoffs, push devices and outbox.
    await tx.delete(appRefreshTokens).where(eq(appRefreshTokens.userId, userId));
    await tx.delete(appPushDevices).where(eq(appPushDevices.userId, userId));
    await tx.delete(appOAuthHandoffs).where(or(eq(appOAuthHandoffs.userId, userId), eq(appOAuthHandoffs.initiatorUserId, userId)));
    await tx.delete(userExternalIdentities).where(eq(userExternalIdentities.userId, userId));
    if (before.email) await tx.delete(emailOtps).where(sql`lower(${emailOtps.email}) = ${before.email.trim().toLowerCase()}`);
    await tx.delete(commentLikes).where(eq(commentLikes.userId, userId));
    await tx.delete(noteLikes).where(eq(noteLikes.userId, userId));
    await tx.delete(comments).where(eq(comments.userId, userId));
    await tx.delete(userNotes).where(eq(userNotes.userId, userId));
    await tx.delete(notificationOutbox).where(eq(notificationOutbox.userId, userId));
    await tx.delete(notifications).where(eq(notifications.userId, userId));
    await tx.delete(recipients).where(eq(recipients.userId, userId));
    await tx.delete(referralRewards).where(eq(referralRewards.referrerId, userId));
    await tx.delete(adminRoleAssignments).where(eq(adminRoleAssignments.userId, userId));
    await tx.delete(linePushLogs).where(eq(linePushLogs.userId, userId));
    await tx.delete(mallWishlistItems).where(eq(mallWishlistItems.userId, userId));
    await tx.delete(memberOnboardingProgress).where(eq(memberOnboardingProgress.userId, userId));
    await tx.delete(mallCartItems).where(eq(mallCartItems.userId, userId));
    const accountWallets = await tx.select({ id: wallets.id }).from(wallets)
      .where(eq(wallets.userId, userId)).orderBy(asc(wallets.id)).for("update");
    for (const wallet of accountWallets) {
      await tx.delete(transactions).where(eq(transactions.walletId, wallet.id));
      await tx.delete(wallets).where(eq(wallets.id, wallet.id));
    }

    // SDK web cookies resolve by openId WITHOUT checking isActive. Rotate it as
    // well as clearing all PII/credentials so pre-deletion sessions cannot find
    // this tombstone. This is not a newly provisioned login/auth identity.
    const erased: Partial<InsertUser> = {
      openId: `deleted:${randomUUID()}`, isActive: false, loginMethod: "deleted",
      piggyId: null, email: null, passwordHash: null, name: "已刪除帳戶",
      avatar: null, phone: null, defaultAddress: null, defaultTaxId: null,
      defaultInvoiceTitle: null, permissions: [], role: "user", level: "NORMAL",
      memberNo: null, referralCode: null, referrerId: null, lineUserId: null,
      lineDisplayName: null, linePictureUrl: null, lineLinkedAt: null,
      emailVerified: false, emailVerifyToken: null, emailVerifyExpiry: null,
      passwordResetToken: null, passwordResetExpiry: null,
      notificationPrefs: { email: false, line: false }, updatedAt: now,
    };
    const [erasedUser] = await tx.update(users).set(erased)
      .where(and(eq(users.id, userId), eq(users.openId, before.openId)))
      .returning({ id: users.id });
    if (!erasedUser) throw new Error("ACCOUNT_DELETION_IDENTITY_CONFLICT");
    await tx.insert(activityLogs).values({
      action: "ACCOUNT_ANONYMIZED", targetId: String(userId), userId,
      userEmail: "", createdAt: now,
      details: JSON.stringify({ subjectUserId: userId,
        identityPolicy: "RETAIN_ANONYMIZED_ID", shipmentCount: affected.length }),
    });
  });
}
