import { useRef, useState } from "react";

type Warehouse = { id: number; name: string; code: string };
type WarehouseQuery<T extends Warehouse> = {
  data?: T[];
  error?: unknown;
  isError?: boolean;
  isLoading?: boolean;
  isPending?: boolean;
  isFetching?: boolean;
  isPlaceholderData?: boolean;
  isFetchedAfterMount?: boolean;
};

/** Only the completion API's currently confirmed authorized list is usable.
 * A default flag, cached list during refetch, or a remembered ID is not authority.
 */
export function useSoleWarehouseContext<T extends Warehouse>(query: WarehouseQuery<T>) {
  const ready = Array.isArray(query.data) && !query.error && !query.isError &&
    !query.isLoading && !query.isPending && !query.isFetching &&
    !query.isPlaceholderData && query.isFetchedAfterMount !== false;
  const options = ready ? query.data! : [];
  const signature = `${ready}:${options.map(w => w.id).join(",")}`;
  // Synchronous render-time tickets invalidate A -> unavailable -> A too. No
  // effect-set default and no frame in which a stale manual choice is accepted.
  const listScope = useRef({ signature, ticket: {} });
  if (listScope.current.signature !== signature) listScope.current = { signature, ticket: {} };
  const listTicket = listScope.current.ticket;
  const [selected, setSelected] = useState<{ id: number; ticket: object } | null>(null);
  const sole = options.length === 1 ? options[0] : null;
  const warehouseId = sole?.id ?? (options.length > 1 && selected?.ticket === listTicket && options.some(w => w.id === selected.id) ? selected.id : 0);
  const operationScope = useRef({ listTicket, warehouseId, ticket: {} });
  if (operationScope.current.listTicket !== listTicket || operationScope.current.warehouseId !== warehouseId) {
    operationScope.current = { listTicket, warehouseId, ticket: {} };
  }
  return { ready, options, sole, warehouseId, ticket: operationScope.current.ticket,
    selectWarehouse: (id: number) => setSelected({ id, ticket: listTicket }) };
}
