import type { createTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import type { WarehouseCompletionContractRouter } from "../../../../server/routers/warehouseCompletion";
/** Reuses existing authenticated transport/provider; ID 15 mounts warehouseCompletion centrally. */
export const warehouseCompletionTrpc = trpc as unknown as ReturnType<typeof createTRPCReact<WarehouseCompletionContractRouter>>;
