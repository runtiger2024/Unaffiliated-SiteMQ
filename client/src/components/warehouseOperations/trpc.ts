import type { createTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import type { WarehouseOperationsContractRouter } from "../../../../server/routers/warehouseOperations";
/** Same existing authenticated provider/proxy; integrator mounts this namespace centrally. */
export const warehouseTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<WarehouseOperationsContractRouter>>;
