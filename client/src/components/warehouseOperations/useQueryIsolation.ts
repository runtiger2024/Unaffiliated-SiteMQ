import {useEffect} from "react";
import {useQueryClient} from "@tanstack/react-query";
import {registerWebSessionCleaner} from "@/lib/v402W0/session";
export function useWarehouseQueryIsolation(){const client=useQueryClient();useEffect(()=>{const predicate=(query:{queryKey:readonly unknown[]})=>Array.isArray(query.queryKey[0])&&query.queryKey[0][0]==="warehouseOperations";const clear=async()=>{const cancel=client.cancelQueries({predicate});client.removeQueries({predicate});await cancel;};const unregister=registerWebSessionCleaner(clear);return()=>{unregister();void clear();};},[client]);}
