import type { createTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import type { WarehouseCompletionContractRouter } from "../../../../server/routers/warehouseCompletion";
/** 使用既有已驗證的 transport/provider；warehouseCompletion 由中央路由管理。 */
export const warehouseCompletionTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<WarehouseCompletionContractRouter>>;
