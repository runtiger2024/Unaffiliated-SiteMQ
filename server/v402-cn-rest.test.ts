// CN-owned copy of original V402 P REST assertions; originals unchanged. Current new imports mapped only.
import { describe, expect, it, vi } from 'vitest';
import { Router } from 'express';
import { initTRPC, TRPCError } from '@trpc/server';
import superjson from 'superjson';
import { z } from 'zod';
import ts from 'typescript';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
function load(path: string, imports: Record<string, unknown>) {
  const module = { exports: {} as any };
  const code = ts.transpileModule(readFileSync('/home/ubuntu/piggy-code-review' + path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText;
  runInNewContext(code, { module, exports: module.exports, console, URL, Set, Map, Error, require: (id: string) => { if (!Object.hasOwn(imports, id)) throw new Error('V402_CN_UNMOCKED_IMPORT:' + id); return imports[id]; } });
  return module.exports;
}
function fixture(authenticated = true) {
  const forbid = vi.fn(() => { throw new Error('V402_TEST_SIDE_EFFECT_FORBIDDEN'); });
  const member = authenticated ? { id: 37, openId: 'offline:37', isActive: true, role: 'user' } : null;
  const core = load('/server/_core/trpc.ts', { '@shared/const': { NOT_ADMIN_ERR_MSG: 'NOT_ADMIN', UNAUTHED_ERR_MSG: 'UNAUTHORIZED' }, '@trpc/server': { initTRPC, TRPCError }, superjson, './env': { ENV: {} }, './rateLimiter': { checkRateLimit: forbid, getClientIp: forbid } });
  const list = vi.fn(async (_memberId: number, _input: unknown) => ({ data: [], items: [], total: 0, unread: 0, hasMore: false, nextCursor: null }));
  const hide = vi.fn(async () => ({ success: true, hidden: true }));
  const restore = vi.fn(async () => ({ success: true, restored: true }));
  const markAll = vi.fn(async () => ({ success: true, updatedCount: 3 }));
  const visibility = vi.fn(async () => ({ hidden: true, canRestore: true, undoUntil: null, revision: 1 }));
  const channels = vi.fn(async () => ({ inApp: true, line: { bound: false, enabled: false }, push: { enabled: false } }));
  const updateChannels = vi.fn(async () => ({ inApp: true, push: { enabled: false } }));
  const notifications = load('/server/routers/notifications.ts', { zod: { z }, '../_core/trpc': core, '../db': { markNotificationRead: forbid, getUserBadgeCounts: forbid }, '../services/notificationSummary': { getUnreadNotificationSummary: forbid }, '../services/v402Notifications': { listVisibleNotifications: list, hideNotification: hide, restoreNotification: restore, notificationVisibilityStatus: visibility, markAllVisibleRead: markAll }, '../services/notificationChannels': { getNotificationChannels: channels, updateNotificationChannels: updateChannels } }).notificationsRouter;
  const verify = vi.fn(async () => null as null | { openId: string; userId: number });
  const auth = vi.fn(async () => member);
  const db = new Proxy({ getUserByOpenId: vi.fn(async () => member) }, { get: (target, key) => Object.hasOwn(target, key) ? target[key as keyof typeof target] : forbid });
  const app = load('/server/appApiRoute.ts', {
    express: { Router }, '@trpc/server': { TRPCError }, '../shared/shipmentCompletion': { shipmentCompletionInputSchema: z.object({ shipmentId: z.number() }) }, '../shared/seaExpressPacking': { seaPackingReplayFields: forbid }, './_core/sdk': { sdk: { authenticateRequest: auth } }, './_core/appJwt': { verifyAppAccessToken: verify }, './db': db, nanoid: { nanoid: forbid }, './linePush': { sendLinePush: forbid },
    './routers/notifications': { notificationsRouter: notifications }, './routers/onboarding': {}, './routers/operationResults': {}, './services/notificationChannels': { updateNotificationChannels: updateChannels }, './routers/shipments': {}, './routers/recipients': {}, './routers/wallet': {}, './routers/packages': {}, './services/appPaymentHandoff': {}, './storage': {}, './services/clientFeatureFlags': {}, './services/companyInvoice': {}, './services/appPackageUpdateInput': {}, '../shared/invoiceReview': {}, './services/v402CentralProof': {},
  }).appApiRouter;
  async function request(method: string, path: string, query: Record<string, unknown> = {}, body: Record<string, unknown> = {}, headers: Record<string, string> = {}) {
    const req: any = { method, url: path, originalUrl: path, query, body, headers, params: {}, userId: 999 };
    return new Promise<any>((resolve, reject) => {
      const res: any = { statusCode: 200, status(value: number) { this.statusCode = value; return this; }, json(value: any) { resolve({ status: this.statusCode, body: value }); return this; } };
      app.handle(req, res, (error: unknown) => reject(error ?? new Error('ROUTE_NOT_FOUND')));
    });
  }
  return { request, list, hide, restore, markAll, visibility, channels, updateChannels, verify, auth, forbid };
}
const uuid = '12345678-1234-4234-8234-123456789012';
describe('CN real Express / original assertions retained, current read-only imports mapped', () => {
  it('list forwards unread/cursor/scope but ignores caller supplied member IDs', async () => {
    const f = fixture(); const result = await f.request('GET', '/api/v1/notifications', { page: '2', limit: '30', readState: 'unread', cursor: 'opaque', scope: 'screen', userId: '999' });
    expect(result.status).toBe(200); expect(f.list).toHaveBeenCalledWith(37, { page: 2, limit: 30, readState: 'unread', cursor: 'opaque', scope: 'screen' }); expect(result.body.meta).toEqual({ page: 2, limit: 30 });
  });
  it.each(['invalid', ['unread'], { value: 'unread' }])('invalid readState %j fails before data query', async readState => {
    const f = fixture(); const result = await f.request('GET', '/api/v1/notifications', { readState }); expect(result.status).toBe(400); expect(f.list).not.toHaveBeenCalled();
  });
  it('anonymous denied before any notification method', async () => {
    const f = fixture(false); expect((await f.request('POST', '/api/v1/notifications/7/hide', {}, { operationId: uuid })).status).toBe(401); expect(f.hide).not.toHaveBeenCalled();
  });
  it('valid Bearer uses its exact claims identity and mismatch is denied', async () => {
    const f = fixture(); f.verify.mockResolvedValueOnce({ openId: 'offline:37', userId: 37 }); expect((await f.request('GET', '/api/v1/notifications', {}, {}, { authorization: 'Bearer OFFLINE_ONLY' })).status).toBe(200); expect(f.auth).not.toHaveBeenCalled(); expect(f.list.mock.calls[0][0]).toBe(37);
    f.verify.mockResolvedValueOnce({ openId: 'offline:37', userId: 999 }); expect((await f.request('GET', '/api/v1/notifications', {}, {}, { authorization: 'Bearer OFFLINE_MISMATCH' })).status).toBe(401); expect(f.list).toHaveBeenCalledTimes(1);
  });
  it('hide and restore bind URL id / own member / exact operation; body cannot override owner', async () => {
    const f = fixture(); expect((await f.request('POST', '/api/v1/notifications/7/hide', {}, { operationId: uuid, id: 999, userId: 999 })).status).toBe(200); expect(f.hide).toHaveBeenCalledWith(37, 7, uuid);
    expect((await f.request('POST', '/api/v1/notifications/7/restore', {}, { operationId: uuid })).status).toBe(200); expect(f.restore).toHaveBeenCalledWith(37, 7, uuid);
  });
  it('invalid hide UUID and invalid target fail before side effects', async () => {
    const f = fixture(); expect((await f.request('POST', '/api/v1/notifications/7/hide', {}, { operationId: 'bad' })).status).toBe(400); expect((await f.request('POST', '/api/v1/notifications/0/hide', {}, { operationId: uuid })).status).toBe(400); expect(f.hide).not.toHaveBeenCalled();
  });
  it('all-read uses the new visible bounded statement and returns confirmed affected count', async () => {
    const f = fixture(); const result = await f.request('POST', '/api/v1/notifications/read-all', {}, { userId: 999 }); expect(result.body.data).toEqual({ success: true, updatedCount: 3 }); expect(f.markAll).toHaveBeenCalledWith(37);
  });
  it('visibility query carries exact operation and member binding', async () => {
    const f = fixture(); expect((await f.request('GET', '/api/v1/notifications/7/visibility', { operationId: uuid })).status).toBe(200); expect(f.visibility).toHaveBeenCalledWith(37, 7, uuid);
  });
  it('channels cannot enable push or update another user', async () => {
    const f = fixture(); expect((await f.request('GET', '/api/v1/notifications/channels')).status).toBe(200); expect(f.channels).toHaveBeenCalledWith(37);
    expect((await f.request('PATCH', '/api/v1/notifications/channels', {}, { push: true })).status).toBe(400); expect(f.updateChannels).not.toHaveBeenCalled();
    expect((await f.request('PATCH', '/api/v1/notifications/channels', {}, { line: false })).status).toBe(200); expect(f.updateChannels).toHaveBeenCalledWith(37, { line: false });
  });
  it('conflict preserves HTTP409 while unexpected SQL error returns only safe fallback', async () => {
    const f = fixture(); f.hide.mockRejectedValueOnce(new TRPCError({ code: 'CONFLICT', message: '通知已更新，請重新整理' })); const conflict = await f.request('POST', '/api/v1/notifications/7/hide', {}, { operationId: uuid }); expect(conflict.status).toBe(409);
    f.hide.mockRejectedValueOnce(new Error('PRIVATE_DATABASE_VALUE')); const result = await f.request('POST', '/api/v1/notifications/7/hide', {}, { operationId: uuid }); expect(result.status).toBe(500); expect(JSON.stringify(result.body)).not.toContain('PRIVATE_DATABASE_VALUE');
  });
});
