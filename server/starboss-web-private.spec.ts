// Batch01 current decorative contract; original safety assertions retained.
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { BRAND_ASSETS } from '@shared/brandVisuals';
import { STARBOSS_ARTWORK } from '@/components/brand/FeatureArtwork';

const state = vi.hoisted(() => ({
  role: 'user',
  status: {
    state: 'UNKNOWN', sourceComplete: true,
    externalBlockers: ['PRIVATE_OBJECT_PROVIDER_UNCONFIGURED'], application: null as any,
  },
  calls: {
    create: vi.fn(), legacyCreate: vi.fn(), issueUpload: vi.fn(), upload: vi.fn(),
    submit: vi.fn(), issueRead: vi.fn(), read: vi.fn(),
  },
}));
vi.mock('@/_core/hooks/useAuth', () => ({ useAuth: () => ({ loading: false, user: { id: 101, role: state.role }, sessionScope: { epoch: 1 } }) }));
vi.mock('@/components/AdminDashboardLayout', () => ({ default: ({ children }: any) => children }));
vi.mock('@/components/UserDashboardLayout', () => ({ default: ({ children }: any) => children }));
vi.mock('@/components/agentSubscription/useQueryIsolation', () => ({ useAgentQueryIsolation: () => {} }));
vi.mock('@/components/agentSubscription/privacyTrpc', () => {
  const mutation = { useMutation: () => ({ mutateAsync: vi.fn(), reset: vi.fn() }) };
  const tracked = (mutateAsync: any) => ({ useMutation: () => ({ mutateAsync, reset: vi.fn() }) });
  return { privacyTrpc: {
    useUtils: () => ({ client: { privateVerification: { adminGetRetentionCleanupReceipt: { query: vi.fn(async () => null) } } }, privateVerification: { invalidate: vi.fn() } }),
    privateVerification: {
      getMyStatus: { useQuery: () => ({ data: state.status, error: null, refetch: vi.fn() }) },
      adminListApplications: { useQuery: () => ({ data: { rows: [], nextCursor: null }, error: null, refetch: vi.fn() }) },
      adminCleanupStatus: { useQuery: () => ({ data: { enabled: false, taskUid: null, limit: 25, lastRunAt: null, lastOutcome: null, schedulerInstalled: false, remoteScheduleVerified: false, externalBlockers: ['PRIVATE_CLEANUP_SCHEDULER_AUTH_NOT_CONFIGURED'] }, error: null, refetch: vi.fn() }) },
      adminConfigureCleanup: mutation, adminRunRetentionCleanup: mutation,
      createApplication: tracked(state.calls.legacyCreate),
      createStarBossApplication: tracked(state.calls.create),
      getStarBossOnboardingContext: { useQuery: () => ({ data: null, error: null, refetch: vi.fn() }) },
      issueUploadToken: tracked(state.calls.issueUpload), uploadDocument: tracked(state.calls.upload),
      submitApplication: tracked(state.calls.submit),
      issueDocumentReadAccess: tracked(state.calls.issueRead), readDocument: tracked(state.calls.read),
      adminReviewApplication: mutation, adminRecordTaxReview: mutation, adminRecordBankArtifact: mutation,
    },
  } };
});
import PrivateVerification from '@/pages/dashboard/PrivateVerification';
import AdminPrivateVerification from '@/pages/admin/AdminPrivateVerification';

beforeEach(() => {
  vi.clearAllMocks();
  state.role = 'user';
  state.status.state = 'UNKNOWN';
  state.status.application = null;
});

function expectDisabledButton(html: string, text: string) {
  const button = Array.from(html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)).find(match => match[2].includes(text));
  expect(button, text).toBeDefined();
  expect(button![1], text).toMatch(/\bdisabled=""/);
}

// BrandArtwork / FeatureDecoration / FeatureHero and PrivateDocumentViewer are all real.
// Only these exact public decorative sources may occur; private previews must not render.
function expectPrivateSSRLocked(html: string) {
  const images = Array.from(html.matchAll(/<img\b[^>]*>/g));
  expect(images.length).toBeGreaterThan(0);
  for (const [tag] of images) {
    const src = tag.match(/\bsrc="([^"]*)"/)?.[1];
    expect([STARBOSS_ARTWORK.private, STARBOSS_ARTWORK.triptych, BRAND_ASSETS.emptyParcel]).toContain(src);
    expect(tag).toContain('alt=""');
  }
  expect(html).not.toContain('alt="當輪私有審核文件"');
  expect(html).not.toContain('aria-label="限時私有文件審核"');
  expect(html).not.toContain('aria-label="私有文件 PDF"');
  expect(html).not.toContain('<object');
  expect(html).not.toMatch(/\b(?:src|data|href)="(?:blob:|data:|[^"]*\/api\/)/);
  expect(html).not.toContain('privateFileUrl');
  expect(html).not.toContain('Cloudinary');
  expect(html).toContain('不代表政府或銀行已驗真');
  expect(html).toContain('收件條件尚未確認，暫時無法建立或上傳文件');
  const uploads = Array.from(html.matchAll(/<input\b[^>]*type="file"[^>]*>/g));
  for (const [tag] of uploads) expect(tag).toMatch(/\bdisabled=""/);
  for (const call of Object.values(state.calls)) expect(call).not.toHaveBeenCalled();
}

describe('03 actual private verification pages SSR with synthetic hook transport', () => {
  it('member form exposes real typed private workflow, no public uploader/fake approval when provider absent', () => {
    const html = renderToStaticMarkup(React.createElement(PrivateVerification));
    expect(html).not.toContain('PRIVATE_OBJECT_PROVIDER_UNCONFIGURED');
    expect(html).not.toContain('可信申請依據識別');
    expect(html).not.toContain('購買依據識別');
    expect(html).not.toContain('驗證條款版本');
    expect(html).toContain('星星老闆年費依據或收件條件待確認');
    expect(html).toContain('本人銀行帳號');
    expect(html).toContain('不代表政府或銀行已驗真');
    expect(html).toContain('告知內容待確認，暫時無法收件');
    expect(html).not.toContain('90天清理');
    expect(html).toContain('data-brand-artwork="private"');
    expect(html).toContain('data-feature-art="private"');
    expect(html).toMatch(/<fieldset\b[^>]*disabled=""/);
    expectDisabledButton(html, '建立本人私有申請');
    expect(html).not.toContain('type="file"');
    expectPrivateSSRLocked(html);
  });

  it('three same-round document slots are rendered with explicit private file formats/limits, no local image proof success', () => {
    state.status.application = { id: 'app_test', ownerId: 101, revision: 0, round: 1, status: 'DRAFT', documents: [], bankAccountMask: '***1234' };
    const html = renderToStaticMarkup(React.createElement(PrivateVerification));
    expect(html).toContain('身分文件正面');
    expect(html).toContain('身分文件背面');
    expect(html).toContain('本人銀行證明');
    expect(html.match(/type="file"/g)).toHaveLength(3);
    expect(html).toContain('JPEG／PNG／PDF，至多5MB');
    expect(html).toContain('等待人工審核');
    expectDisabledButton(html, '送出本輪完整文件等待人工審核');
    expectPrivateSSRLocked(html);
  });

  it('real brand SSR with existing private documents leaks no file URL, calls no private API and enables no upload when provider absent', () => {
    const privateUrls = ['https://private.invalid/provider-absent-id-front.png?token=private_test', 'https://private.invalid/provider-absent-bank-proof.pdf?token=private_test'];
    state.status.application = {
      id: 'app_test', ownerId: 101, revision: 2, round: 1, status: 'DRAFT', bankAccountMask: '***1234',
      privateFileUrl: privateUrls[0],
      documents: [
        { documentId: 'private_doc_front', slot: 'ID_FRONT', status: 'UPLOADED', privateFileUrl: privateUrls[0], url: privateUrls[0] },
        { documentId: 'private_doc_bank', slot: 'BANK_PROOF', status: 'UPLOADED', privateFileUrl: privateUrls[1], url: privateUrls[1] },
      ],
    };
    const html = renderToStaticMarkup(React.createElement(PrivateVerification));
    expect(html).toContain('data-brand-artwork="private"');
    expect(html.match(/授權讀取當輪私有文件/g)).toHaveLength(2);
    const readButtons = Array.from(html.matchAll(/<button\b([^>]*)>([\s\S]*?)<\/button>/g)).filter(match => match[2].includes('授權讀取當輪私有文件'));
    for (const button of readButtons) expect(button[1]).toMatch(/\bdisabled=""/);
    for (const url of privateUrls) expect(html).not.toContain(url);
    expect(html).not.toContain('private.invalid');
    expect(html).not.toContain('・APPROVED');
    expect(html.match(/type="file"/g)).toHaveLength(3);
    expectDisabledButton(html, '送出本輪完整文件等待人工審核');
    expectPrivateSSRLocked(html);
  });

  it.each(['REJECTED', 'APPROVED'])('terminal %s exposes a complete new round, never overwrites old uploads', status => {
    state.status.application = { id: 'app_test', ownerId: 101, revision: 5, round: 1, status, documents: [], bankAccountMask: '***1234' };
    const html = renderToStaticMarkup(React.createElement(PrivateVerification));
    expect(html).toContain('建立本人私有申請');
    expect(html).toContain('新一輪須重新填寫本人資料並上傳完整三張文件');
    expect(html).toContain(status === 'REJECTED' ? '退回補件・建立新一輪申請' : '更換本人銀行或資料・重新申請');
    expect(html).not.toContain('type="file"');
    expectDisabledButton(html, '建立本人私有申請');
    expectPrivateSSRLocked(html);
  });

  it('submitted round does not expose replacement creation or local upload', () => {
    state.status.application = { id: 'app_test', ownerId: 101, revision: 4, round: 1, status: 'SUBMITTED', documents: [] };
    const html = renderToStaticMarkup(React.createElement(PrivateVerification));
    expect(html).not.toContain('建立本人私有申請');
    expect(html).not.toContain('type="file"');
    expectPrivateSSRLocked(html);
  });

  it('staff/user roles get no admin sensitive interface, genuine admin sees exact TWD and UNKNOWN artifact workflow', () => {
    for (const role of ['user', 'staff']) {
      state.role = role;
      const html = renderToStaticMarkup(React.createElement(AdminPrivateVerification));
      expect(html).toContain('僅真管理員');
      expect(html).not.toContain('銀行證據 SHA-256');
    }
    state.role = 'admin';
    const html = renderToStaticMarkup(React.createElement(AdminPrivateVerification));
    expect(html).toContain('銀行證據 SHA-256');
    expect(html).toContain('總額（NT$）');
    expect(html).toContain('未知（禁止重付）');
    expect(html).toContain('mismatch 不提供人工豁免');
    expect(html).toContain('第三方簽章來源為選配，不是必備');
    expect(html).not.toContain('moneyCents');
  });
});
