import { z } from 'zod';
import { protectedProcedure, router } from '../_core/trpc';
import { markNotificationRead, getUserBadgeCounts } from '../db';
import { getUnreadNotificationSummary } from '../services/notificationSummary';
import { listVisibleNotifications,hideNotification,restoreNotification,notificationVisibilityStatus,markAllVisibleRead } from '../services/v402Notifications';
import { getNotificationChannels,updateNotificationChannels,updateLinePreference } from '../services/notificationChannels';
const visibility=z.object({id:z.number().int().positive(),operationId:z.string().uuid()}).strict();
const hideInput=visibility.extend({expectedVisibilityRevision:z.number().int().min(0).max(2147483646).optional()});
const restoreInput=visibility.extend({hiddenRevision:z.number().int().min(1).max(2147483646).optional()});
export const notificationListInput=z.object({page:z.number().int().min(1).default(1),limit:z.number().int().min(1).max(100).default(20),readState:z.enum(['all','unread','read']).optional(),cursor:z.string().max(1024).optional(),scope:z.string().min(1).max(64).optional()}).strict();
export const notificationsRouter=router({
 unreadCount:protectedProcedure.query(({ctx})=>getUnreadNotificationSummary(ctx.user.id)),
 list:protectedProcedure.input(notificationListInput).query(({ctx,input})=>listVisibleNotifications(ctx.user.id,input)),
 badgeCounts:protectedProcedure.query(({ctx})=>getUserBadgeCounts(ctx.user.id)),
 markRead:protectedProcedure.input(z.object({id:z.number().int().positive()})).mutation(async({ctx,input})=>{await markNotificationRead(input.id,ctx.user.id);return {success:true};}),
 markAllRead:protectedProcedure.mutation(({ctx})=>markAllVisibleRead(ctx.user.id)),
 hide:protectedProcedure.input(hideInput).mutation(({ctx,input})=>input.expectedVisibilityRevision===undefined?hideNotification(ctx.user.id,input.id,input.operationId):hideNotification(ctx.user.id,input.id,input.operationId,input.expectedVisibilityRevision)),
 restore:protectedProcedure.input(restoreInput).mutation(({ctx,input})=>input.hiddenRevision===undefined?restoreNotification(ctx.user.id,input.id,input.operationId):restoreNotification(ctx.user.id,input.id,input.operationId,input.hiddenRevision)),
 visibilityStatus:protectedProcedure.input(visibility).query(({ctx,input})=>notificationVisibilityStatus(ctx.user.id,input.id,input.operationId)),
 channels:protectedProcedure.query(({ctx})=>getNotificationChannels(ctx.user.id)),
 updateChannels:protectedProcedure.input(z.object({email:z.boolean().optional(),line:z.boolean().optional(),expectedStored:z.boolean().nullable().optional()}).strict().refine(v=>v.email!==undefined||v.line!==undefined,'請選擇要更新的設定')).mutation(({ctx,input})=>updateNotificationChannels(ctx.user.id,input)),
 updateLinePreference:protectedProcedure.input(z.object({enabled:z.boolean(),expectedStored:z.boolean().nullable()}).strict()).mutation(({ctx,input})=>updateLinePreference(ctx.user.id,input)),
});
