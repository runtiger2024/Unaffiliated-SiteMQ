import { trpc } from "@/lib/trpc";
/** Central namespace is mounted; reuse the original authenticated proxy/provider. */
export const agentTrpc = trpc;
