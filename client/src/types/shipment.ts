import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";
export type ShipmentDetail = inferRouterOutputs<AppRouter>["shipments"]["getById"];
export type ShipmentListItem = inferRouterOutputs<AppRouter>["shipments"]["list"]["data"][number];
export type EcpayInfo = NonNullable<ShipmentDetail["ecpayInfo"]>;
export interface PaginatedResponse<T> { data: T[]; total: number; page: number; limit: number; hasMore?: boolean; dataReadAt?: string }
export type Recipient = inferRouterOutputs<AppRouter>["recipients"]["list"][number];
