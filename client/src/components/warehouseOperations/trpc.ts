import type { createTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import type { WarehouseOperationsContractRouter } from "../../../../server/routers/warehouseOperations";
/** 使用同一既有已驗證的 provider/proxy 與中央服務命名空間。 */
export const warehouseTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<WarehouseOperationsContractRouter>>;
