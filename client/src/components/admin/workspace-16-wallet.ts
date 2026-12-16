export type WalletStep = "source" | "data" | "preview" | "result";

export type WalletWork = "overpayment" | "history";

export function walletWorkFromHash(hash: string): WalletWork {
  return hash === "#history" ? "history" : "overpayment";
}

export function walletHashForWork(work: WalletWork): string {
  return work === "history" ? "#history" : "";
}

export function syncWalletWorkHash(work: WalletWork): void {
  if (typeof window === "undefined") return;
  window.history.replaceState(
    window.history.state,
    "",
    `${window.location.pathname}${window.location.search}${walletHashForWork(work)}`
  );
}

export type WalletWorkspaceState = {
  dirty: boolean;
  busy: boolean;
  pending: boolean;
};

/** Work selection is presentation only; it must never preview or credit a payment. */
export function canSelectWalletStep(
  next: string,
  state: {
    busy: boolean;
    hasSource: boolean;
    hasReview: boolean;
    hasPending: boolean;
    hasResult: boolean;
  }
): next is WalletStep {
  if (state.busy) return false;
  if (state.hasPending || state.hasResult) return next === "result";
  if (next === "source") return true;
  if (next === "data") return state.hasSource;
  if (next === "preview") return state.hasReview;
  return false;
}
