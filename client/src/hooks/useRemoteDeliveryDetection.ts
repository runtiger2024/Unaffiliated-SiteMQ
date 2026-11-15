import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc";
import { createBoundRequestGuard, type BoundRequestToken } from "@/lib/remoteDeliveryUi";

type DetectionResult = Awaited<ReturnType<ReturnType<typeof trpc.calculator.detectRemoteArea.useMutation>["mutateAsync"]>>;

export function useRemoteDeliveryDetection(address: string, configBinding = "") {
  const mutation = trpc.calculator.detectRemoteArea.useMutation();
  const detectRef = useRef(mutation.mutateAsync);
  detectRef.current = mutation.mutateAsync;
  const binding = JSON.stringify([address, configBinding]);
  const guard = useRef(createBoundRequestGuard(binding)).current;
  guard.bind(binding);
  const [state, setState] = useState<{
    token: BoundRequestToken;
    status: "detecting" | "success" | "error";
    result: DetectionResult | null;
  } | null>(null);

  useEffect(() => {
    const token = guard.begin(binding);
    setState(null);
    if (!address.trim()) return () => guard.invalidate();
    setState({ token, status: "detecting", result: null });
    const timer = setTimeout(async () => {
      try {
        const result = await detectRef.current({ address });
        let expectedRevision: unknown;
        try { expectedRevision = JSON.parse(configBinding)?.revision; } catch { /* legacy caller has no config snapshot */ }
        if (typeof expectedRevision === "string" && result.configRevision && result.configRevision !== expectedRevision) {
          if (guard.isCurrent(token)) setState({ token, status: "error", result: null });
          return;
        }
        if (guard.isCurrent(token)) setState({ token, status: "success", result });
      } catch {
        if (guard.isCurrent(token)) setState({ token, status: "error", result: null });
      }
    }, 600);
    return () => {
      clearTimeout(timer);
      guard.invalidate();
    };
  }, [address, binding, guard]);

  const current = state && guard.isCurrent(state.token) ? state : null;
  return {
    result: current?.result ?? null,
    detecting: !!address.trim() && (!current || current.status === "detecting"),
    error: current?.status === "error",
    invalidate: () => guard.invalidate(),
  };
}
