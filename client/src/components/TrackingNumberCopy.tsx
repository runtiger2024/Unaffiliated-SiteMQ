import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  getWebSession,
  subscribeWebSession,
  isCurrentWebSession,
  type WebSession,
} from "@/lib/v402W0/session";
export function copyableTrackingNumber(
  value: string | null | undefined
): string | null {
  if (typeof value !== "string" || /[\u0000-\u001f\u007f]/.test(value))
    return null;
  const text = value.trim();
  if (
    !text ||
    ["待補", "物流編號待補", "待確認", "未提供", "-"].includes(text) ||
    /^PRE-[A-Za-z0-9_-]{10}$/.test(text)
  )
    return null;
  return text;
}
export function TrackingNumberCopy({
  value,
  recordKey,
  dataScope,
  disabled = false,
}: {
  value: string | null | undefined;
  recordKey: string;
  dataScope?: WebSession;
  disabled?: boolean;
}) {
  const scope = useSyncExternalStore(
    subscribeWebSession,
    getWebSession,
    getWebSession
  );
  const expected = dataScope ?? scope;
  const text = copyableTrackingNumber(value);
  const identity = `${expected.accountId}:${expected.epoch}:${recordKey}:${text}`;
  const live = useRef(identity);
  live.current = identity;
  const turn = useRef(0),
    locked = useRef(false),
    timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [feedback, setFeedback] = useState<{
    identity: string;
    state: "idle" | "pending" | "copied" | "error";
  }>({ identity, state: "idle" });
  useEffect(() => {
    ++turn.current;
    locked.current = false;
    if (timer.current) clearTimeout(timer.current);
    setFeedback({ identity, state: "idle" });
    return () => {
      ++turn.current;
      if (timer.current) clearTimeout(timer.current);
      locked.current = false;
    };
  }, [identity]);
  const state = feedback.identity === identity ? feedback.state : "idle";
  const usable =
    !disabled &&
    text !== null &&
    expected.accountId !== null &&
    isCurrentWebSession(expected);
  const copy = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    if (
      !usable ||
      live.current !== identity ||
      locked.current ||
      !isCurrentWebSession(expected)
    )
      return;
    locked.current = true;
    const ticket = ++turn.current;
    setFeedback({ identity, state: "pending" });
    try {
      if (!navigator.clipboard?.writeText)
        throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(text!);
      if (
        ticket !== turn.current ||
        live.current !== identity ||
        !isCurrentWebSession(expected)
      )
        return;
      setFeedback({ identity, state: "copied" });
      timer.current = setTimeout(() => {
        if (
          ticket === turn.current &&
          live.current === identity &&
          isCurrentWebSession(expected)
        ) {
          locked.current = false;
          setFeedback({ identity, state: "idle" });
        }
      }, 1000);
    } catch {
      if (
        ticket !== turn.current ||
        live.current !== identity ||
        !isCurrentWebSession(expected)
      )
        return;
      locked.current = false;
      setFeedback({ identity, state: "error" });
    }
  };
  return (
    <span className="inline-flex items-center flex-wrap gap-2">
      <span className="font-mono break-all select-text">
        {text ?? "物流編號待補"}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="複製物流編號"
        aria-busy={state === "pending"}
        disabled={!usable || state === "pending" || state === "copied"}
        onClick={copy}
      >
        {state === "copied"
          ? "已複製"
          : state === "pending"
            ? "複製中…"
            : "複製"}
      </Button>
      <span role="status" aria-live="polite" className="text-xs">
        {state === "copied"
          ? "已複製物流編號"
          : state === "error"
            ? "無法複製，請重試或手動選取物流編號。"
            : ""}
      </span>
    </span>
  );
}
