export type CoinReviewGroup = "activities" | "ambassador";
export const COIN_REVIEW_PATH = "/admin/piggy-coins";
export const COIN_REVIEW_CARD = "coin-application-review";
export const COIN_REVIEW_HASHES = {
  activities: "#coin-application-review",
  ambassador: "#ambassador-review",
} as const;
export function coinReviewGroupFromHash(hash: string): CoinReviewGroup | null {
  if (hash === COIN_REVIEW_HASHES.activities) return "activities";
  if (hash === COIN_REVIEW_HASHES.ambassador || hash === "#ambassador") return "ambassador";
  return null;
}
export function coinReviewPath(group: CoinReviewGroup): string {
  return COIN_REVIEW_PATH + COIN_REVIEW_HASHES[group];
}
export function scrollToCoinReview(doc: Pick<Document, "getElementById">): void {
  const card = doc.getElementById(COIN_REVIEW_CARD);
  card?.scrollIntoView({ block: "start", behavior: "auto" });
  card?.focus({ preventScroll: true });
}
export type CoinReviewTask = {
  id: string;
  activityId: string;
  status: string;
  userId: number;
  memberNo: string | null;
  memberName: string | null;
  url: string | null;
  evidence: string;
  verificationEvidence?: string | null;
  periodsPaid: number;
  periods: number;
  nextDueAt: string | null;
  lastPaidAt: string | null;
  phrase?: string | null;
  wordCount?: number | null;
  durationSeconds?: number | null;
};
export function isCoinReviewTask(row: any): row is CoinReviewTask {
  return !!row && typeof row.id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(row.id) &&
    typeof row.activityId === "string" && typeof row.status === "string" &&
    Number.isSafeInteger(row.userId) && row.userId > 0 &&
    (row.memberNo === null || typeof row.memberNo === "string") &&
    (row.memberName === null || typeof row.memberName === "string") &&
    typeof row.evidence === "string" && (row.url === null || typeof row.url === "string") &&
    Number.isSafeInteger(row.periods) && row.periods > 0 &&
    Number.isSafeInteger(row.periodsPaid) && row.periodsPaid >= 0 && row.periodsPaid <= row.periods &&
    [row.nextDueAt, row.lastPaidAt].every(v => v === null || typeof v === "string" && Number.isFinite(Date.parse(v)));
}
export const coinReviewEvidenceValid = (evidence: string) => evidence.trim().length >= 3 && evidence.trim().length <= 4000;
const taiwanMonth = (date: number) => new Date(date + 8 * 3600000).toISOString().slice(0, 7);
export function coinReviewDue(row: CoinReviewTask, now = Date.now()): boolean {
  return row.status === "ACTIVE" && row.periodsPaid < row.periods && !!row.nextDueAt &&
    Number.isFinite(Date.parse(row.nextDueAt)) && Date.parse(row.nextDueAt) <= now &&
    (!row.lastPaidAt || taiwanMonth(Date.parse(row.lastPaidAt)) !== taiwanMonth(now));
}
export function coinReviewDueLabel(row: CoinReviewTask, now = Date.now()): string {
  if (row.status !== "ACTIVE") return "無待發期次";
  return coinReviewDue(row, now) ? "已到期，待本期人工核實" : "尚未符合本期發放資格";
}
/** Recheck the original selected application against a fresh admin read before persisting a receipt. */
export function coinReviewPayload(
  selected: CoinReviewTask,
  latest: unknown,
  group: CoinReviewGroup,
  action: "APPROVE" | "REJECT" | "VERIFY" | "STOP",
  evidence: string,
  now = Date.now(),
) {
  if (!isCoinReviewTask(latest) || !isCoinReviewTask(selected) || latest.id !== selected.id ||
      latest.userId !== selected.userId || latest.activityId !== selected.activityId ||
      (group === "ambassador") !== (latest.activityId === "ambassador_launch") ||
      latest.status !== selected.status || latest.periodsPaid !== selected.periodsPaid ||
      latest.periods !== selected.periods || latest.nextDueAt !== selected.nextDueAt || latest.lastPaidAt !== selected.lastPaidAt ||
      latest.url !== selected.url || latest.evidence !== selected.evidence || latest.phrase !== selected.phrase ||
      latest.wordCount !== selected.wordCount || latest.durationSeconds !== selected.durationSeconds)
    throw Error("申請資料已更新，請重新讀取後核實");
  if (!coinReviewEvidenceValid(evidence)) throw Error("管理核實證據／理由須為 3 至 4,000 字");
  if (action === "APPROVE" || action === "REJECT") {
    if (latest.status !== "PENDING") throw Error("申請已非待審核狀態");
    return { submissionId: latest.id, decision: action, evidence: evidence.trim() };
  }
  if (latest.status !== "ACTIVE") throw Error("申請已非分期發放中狀態");
  if (action === "VERIFY" && !coinReviewDue(latest, now)) throw Error("尚未符合本期發放資格");
  return { submissionId: latest.id, valid: action === "VERIFY", evidence: evidence.trim() };
}
