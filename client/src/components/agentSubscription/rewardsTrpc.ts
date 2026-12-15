import type { createTRPCReact } from "@trpc/react-query";
import type { router } from "../../../../server/_core/trpc";
import type { agentRewardsRouter } from "../../../../server/routers/agentRewards";
import { trpc } from "@/lib/trpc";
// 使用既有已驗證的 proxy/provider；此服務命名空間由中央路由管理。
// 使用伺服器原有服務，不使用 mock 或 fallback。
type RewardClientRouter = ReturnType<typeof router<{ agentRewards: typeof agentRewardsRouter }>>;
export const rewardsTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<RewardClientRouter>>;
