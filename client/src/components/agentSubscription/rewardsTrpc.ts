import type { createTRPCReact } from "@trpc/react-query";
import type { router } from "../../../../server/_core/trpc";
import type { agentRewardsRouter } from "../../../../server/routers/agentRewards";
import { trpc } from "@/lib/trpc";
// Exactly the existing authenticated proxy/provider. The integrator mounts this
// already implemented server namespace in the central router; no mock or fallback.
type RewardClientRouter = ReturnType<typeof router<{ agentRewards: typeof agentRewardsRouter }>>;
export const rewardsTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<RewardClientRouter>>;
