import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { registerWebSessionCleaner } from "@/lib/v402W0/session";

/** Central private-query map does not yet include this new namespace. Explicit
 * cancellation/removal prevents another account receiving prior cached orders. */
export function useAgentQueryIsolation() {
  const client = useQueryClient();
  useEffect(() => {
    const predicate = (query: { queryKey: readonly unknown[] }) => {
      const head = query.queryKey[0];
      return Array.isArray(head) && ["agentSubscriptions", "agentRewards", "privateVerification"].includes(String(head[0]));
    };
    const clear = async () => {
      const cancel = client.cancelQueries({ predicate });
      client.removeQueries({ predicate });
      await cancel;
    };
    const unregister = registerWebSessionCleaner(clear);
    return () => { unregister(); void clear(); };
  }, [client]);
}
