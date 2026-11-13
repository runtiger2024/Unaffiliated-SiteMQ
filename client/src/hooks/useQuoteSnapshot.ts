import { useCallback, useEffect, useRef, useState } from "react";
import { createBoundRequestGuard, type BoundRequestToken } from "@/lib/remoteDeliveryUi";

export function useQuoteSnapshot<T>(binding: string) {
  const guard = useRef(createBoundRequestGuard(binding)).current;
  guard.bind(binding);
  const [snapshot, setSnapshot] = useState<{ token: BoundRequestToken; value: T } | null>(null);
  const [pendingToken, setPendingToken] = useState<BoundRequestToken | null>(null);
  useEffect(() => () => guard.invalidate(), [guard]);

  const invalidate = useCallback(() => {
    guard.invalidate();
    setSnapshot(null);
  }, [guard]);
  const begin = () => {
    const token = guard.begin(binding);
    setSnapshot(null);
    setPendingToken(token);
    return token;
  };
  const accept = (token: BoundRequestToken, value: T) => {
    if (!guard.isCurrent(token)) return false;
    setSnapshot({ token, value });
    return true;
  };
  const finish = (token: BoundRequestToken) => {
    if (guard.isCurrent(token)) setPendingToken(null);
  };
  const current = snapshot && guard.isCurrent(snapshot.token) ? snapshot : null;
  return {
    result: current?.value ?? null,
    pending: !!pendingToken && guard.isCurrent(pendingToken),
    invalidate,
    begin,
    accept,
    finish,
    isCurrent: guard.isCurrent,
    isResultCurrent: () => !!current && guard.isCurrent(current.token),
  };
}
