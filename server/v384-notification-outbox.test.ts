import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
const mocks = vi.hoisted(() => ({ database: vi.fn(), dispatch: vi.fn(), factory: vi.fn() }));
vi.mock('./db', () => ({ getDb: mocks.database }));
vi.mock('./services/scheduledLineNotificationDispatcher', () => ({ createDefaultScheduledLineNotificationDispatcher: mocks.factory }));
import { dispatchNotificationOutbox } from './services/notificationOutbox';

describe('V384 outbox compatibility delegates to current safe worker, synthetic only', () => {
  beforeEach(() => { vi.resetAllMocks(); mocks.factory.mockReturnValue(mocks.dispatch); });
  it('preserves full safe dispatcher outcomes including terminal UNKNOWN, not boolean fallback', async () => {
    const result = { claimed: 2, sent: 0, retrying: 0, skipped: 1, unknown: 1, blocked: 0, recoveredUnknown: 0 };
    mocks.dispatch.mockResolvedValue(result); await expect(dispatchNotificationOutbox(25)).resolves.toEqual(result);
    expect(mocks.factory).toHaveBeenCalledWith(mocks.database); expect(mocks.dispatch).toHaveBeenCalledWith(25); expect(mocks.database).not.toHaveBeenCalled();
  });
  it('uses the safe worker batch validation rather than creating an independent claim/send route', async () => {
    mocks.dispatch.mockRejectedValue(Error('SCHEDULED_LINE_BATCH_INVALID')); await expect(dispatchNotificationOutbox(0)).rejects.toThrow('BATCH_INVALID'); expect(mocks.dispatch).toHaveBeenCalledWith(0);
  });
  it('is lazy and executes only when called, no immediate fire-and-forget', async () => {
    expect(mocks.dispatch).not.toHaveBeenCalled(); mocks.dispatch.mockResolvedValue({ claimed: 0 }); await dispatchNotificationOutbox(); expect(mocks.dispatch).toHaveBeenCalledOnce();
  });
  it('durable schema/index and original endpoint retained, compatibility has no sendLinePush/claim allowlist', () => {
    const schema = readFileSync(new URL('../drizzle/schema.ts', import.meta.url), 'utf8');
    const entry = readFileSync(new URL('./_core/index.ts', import.meta.url), 'utf8');
    const compatibility = readFileSync(new URL('./services/notificationOutbox.ts', import.meta.url), 'utf8');
    expect(schema).toContain('notificationOutbox_notificationId_unique'); expect(entry).toContain('"/api/scheduled/notification-outbox"');
    expect(compatibility).toContain('return createDefaultScheduledLineNotificationDispatcher(getDb)(limit)'); expect(compatibility).not.toContain('sendLinePush('); expect(compatibility).not.toContain('claimNextNotificationOutbox('); expect(compatibility).not.toContain('setInterval(');
  });
});
