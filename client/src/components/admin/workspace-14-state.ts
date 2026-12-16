import { useEffect } from "react";
import { coinReviewGroupFromHash, coinReviewPath } from "@/lib/coinAdminReview";

export type CoinWorkId =
  | "activities"
  | "ambassador"
  | "manual"
  | "records"
  | "settings";
export type CoinWorkspaceState = {
  dirty: boolean;
  blocked: boolean;
  busy: boolean;
};
export const EMPTY_COIN_WORK_STATE: CoinWorkspaceState = {
  dirty: false,
  blocked: false,
  busy: false,
};
export function coinWorkFromHash(hash: string): CoinWorkId | null {
  const review = coinReviewGroupFromHash(hash);
  if (review) return review;
  if (hash === "#coin-manual-adjustment") return "manual";
  if (hash === "#coin-records") return "records";
  if (hash === "#coin-settings") return "settings";
  return null;
}
export function coinWorkPath(work: CoinWorkId): string {
  return work === "activities" || work === "ambassador"
    ? coinReviewPath(work)
    : `/admin/piggy-coins#${work === "manual" ? "coin-manual-adjustment" : work === "records" ? "coin-records" : "coin-settings"}`;
}
export function useCoinWorkspaceState(
  onState: ((state: CoinWorkspaceState) => void) | undefined,
  dirty: boolean,
  blocked: boolean,
  busy = false
) {
  useEffect(() => {
    onState?.({ dirty, blocked, busy });
  }, [onState, dirty, blocked, busy]);
}
/** The existing writer has one note field. Keep both staff inputs in that original field. */
export function adjustmentReasonNote(reason: string, note: string): string {
  if (!reason.trim()) throw Error("調整原因必填");
  const text = `原因：${reason.trim()}\n備註：${note.trim()}`;
  if (!note.trim() || text.length > 1000)
    throw Error("調整備註必填，原因與備註合計須為 1 至 1000 字");
  return text;
}
