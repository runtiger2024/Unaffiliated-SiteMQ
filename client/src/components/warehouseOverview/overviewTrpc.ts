import type { createTRPCReact } from "@trpc/react-query";
import { trpc } from "@/lib/trpc";
import type { WarehouseOverviewContractRouter } from "../../../../server/routers/warehouseOverview";
/** Reuses existing authenticated provider/transport; no second client or session is created. */
export const warehouseOverviewTrpc = trpc as unknown as ReturnType<
  typeof createTRPCReact<WarehouseOverviewContractRouter>
>;
