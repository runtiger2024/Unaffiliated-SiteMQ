export function mallDetailReadAccess(
  actor: { id: number; role: string; isActive: boolean } | null | undefined,
  grants: readonly string[] | undefined,
  accountId: number | null,
  readsReady: boolean,
): { member: boolean; refund: boolean } {
  if (!readsReady || !actor?.isActive || actor.id !== accountId || !grants) {
    return { member: false, refund: false };
  }
  return {
    member: actor.role === "admin" || grants.includes("super_admin") || grants.includes("users"),
    // Original refund authority requires a currently active role=admin, not a warehouse grant.
    refund: actor.role === "admin",
  };
}
