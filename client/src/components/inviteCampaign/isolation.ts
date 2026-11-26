import { useEffect } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { registerWebSessionCleaner } from '@/lib/v402W0/session';
export function useInviteCampaignIsolation(){const client=useQueryClient();useEffect(()=>{const predicate=(q:{queryKey:readonly unknown[]})=>Array.isArray(q.queryKey[0])&&q.queryKey[0][0]==='inviteCampaign';const clear=async()=>{const p=client.cancelQueries({predicate});client.removeQueries({predicate});await p;};const unregister=registerWebSessionCleaner(clear);return()=>{unregister();void clear();};},[client]);}
