import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useState,
} from "react";

export type OrderWorkSafety = { dirty: boolean; blocked: boolean };
type SafetyRegistry = {
  report: (id: string, value: OrderWorkSafety | null) => void;
};
export const OrderWorkSafetyContext = createContext<SafetyRegistry | null>(
  null
);

export function summarizeOrderWorkSafety(
  values: readonly OrderWorkSafety[]
): OrderWorkSafety {
  return {
    dirty: values.some(value => value.dirty),
    blocked: values.some(value => value.blocked),
  };
}

export function useOrderWorkSafetyRegistry() {
  const [entries, setEntries] = useState<Record<string, OrderWorkSafety>>({});
  const report = useCallback((id: string, value: OrderWorkSafety | null) => {
    setEntries(current => {
      if (
        value &&
        current[id]?.dirty === value.dirty &&
        current[id]?.blocked === value.blocked
      )
        return current;
      if (!value && !current[id]) return current;
      const next = { ...current };
      if (value) next[id] = value;
      else delete next[id];
      return next;
    });
  }, []);
  return { report, ...summarizeOrderWorkSafety(Object.values(entries)) };
}

// Each original workflow reports its own state; switching presentation never clears it.
export function useOrderWorkSafety(dirty: boolean, blocked: boolean) {
  const registry = useContext(OrderWorkSafetyContext);
  const id = useId();
  const report = registry?.report;
  useEffect(() => {
    report?.(id, { dirty, blocked });
  }, [report, id, dirty, blocked]);
  useEffect(
    () => () => {
      report?.(id, null);
    },
    [report, id]
  );
}
