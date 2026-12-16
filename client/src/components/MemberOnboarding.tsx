import { UiText } from "@/components/UiText";
import { useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { useAuth } from '@/_core/hooks/useAuth';
import { trpc } from '@/lib/trpc';
import UserDashboardLayout from '@/components/UserDashboardLayout';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { MemberWarehouseShareCard } from '@/components/MemberWarehouseShareCard';
import { useWHRead } from '@/lib/v402WH/useWHRead';
import { LogisticsTutorialContent } from '@/components/LogisticsTutorial';
import { onboardingUpdateInput, onboardingStatuses, type MemberOnboardingDTO } from '@shared/memberOnboarding';
import type { z } from 'zod';
export function validOnboarding(value: MemberOnboardingDTO): MemberOnboardingDTO {
  if (!value || !onboardingStatuses.includes(value.status) || !Number.isSafeInteger(value.revision) || value.revision < 0 || !Number.isInteger(value.doneMask) || value.doneMask < 0 || value.doneMask > 15 || ![0, 4].includes(value.deferredMask) || (value.doneMask & value.deferredMask) !== 0 || value.firstPrealertRecordedAt !== null && (typeof value.firstPrealertRecordedAt !== 'string' || !Number.isFinite(Date.parse(value.firstPrealertRecordedAt))) || value.status === 'completed' && (value.doneMask | value.deferredMask) !== 15 || (value.doneMask & 4) !== 0 && !value.firstPrealertRecordedAt) throw new Error('教學資料待確認');
  return value;
}
export function MemberOnboardingEntry() {
  const { user } = useAuth(); const [, navigate] = useLocation(); const utils = trpc.useUtils();
  const read = useWHRead('onboarding.get:entry', async () => validOnboarding(await utils.client.onboarding.get.query()), !!user);
  if (!user || user.id !== read.scope.accountId) return null;
  return <section aria-label="物流教學入口" className="rounded-xl border bg-white p-4"><h3 className="font-bold">物流教學</h3><Button variant="outline" onClick={() => navigate('/dashboard/onboarding')}>{read.value?.status === 'not_started' && read.value.eligible ? '開始教學' : '繼續／重新查看教學'}</Button>{read.failureKind && <p role="status"><UiText id="copy.9e92829c1500f1c89fcf" fallback={"暫時無法讀取教學進度，請稍後再試。"} /></p>}</section>;
}
export function MemberOnboardingContent() {
  const { user } = useAuth(); const [, navigate] = useLocation(); const utils = trpc.useUtils();
  const read = useWHRead('onboarding.get:page', async () => validOnboarding(await utils.client.onboarding.get.query()), !!user);
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null);
  const [write, setWrite] = useState<{ key: string; state: 'idle' | 'saving' | 'unknown' } | null>(null);
  const lock = useRef<{ key: string } | null>(null);
  const [replay, setReplay] = useState(false);
  const state = write?.key === read.key ? write.state : 'idle'; const progress = read.value;
  const completed = progress ? progress.doneMask | progress.deferredMask | (progress.firstPrealertRecordedAt ? 4 : 0) : 0;
  const step = [1, 2, 3, 4].find(s => (completed & (1 << (s - 1))) === 0) ?? 4;
  const say = (text: string) => { if (read.isCurrent()) setNotice({ key: read.key, text }); };
  const save = async (patch: Omit<z.input<typeof onboardingUpdateInput>, 'expectedRevision'>) => {
    if (!read.isCurrent() || !progress || read.pending || read.failureKind || state !== 'idle' || lock.current?.key === read.key) return;
    const ticket = { key: read.key }; lock.current = ticket; setWrite({ key: read.key, state: 'saving' });
    try {
      const result = validOnboarding(await utils.client.onboarding.update.mutate(onboardingUpdateInput.parse({ ...patch, expectedRevision: progress.revision })));
      if (!read.isCurrent()) return;
      if (result.revision <= progress.revision) throw new Error('未確認保存');
      read.replace(result); setWrite({ key: read.key, state: 'idle' }); setReplay(false); say('教學進度已保存。');
    } catch { if (read.isCurrent()) { setWrite({ key: read.key, state: 'unknown' }); say('尚未確認教學進度是否已儲存，請重新讀取確認，勿重複送出。'); } }
    finally { if (read.isCurrent() && lock.current === ticket) lock.current = null; }
  };
  const confirmRead = async () => { if (!read.isCurrent()) return; const result = await read.reload(); if (result && read.isCurrent()) { setWrite({ key: read.key, state: 'idle' }); say('教學進度已更新，請先確認先前操作是否已儲存，再繼續。'); } };
  const completeStep = () => {
    if (!progress || step === 3 && !progress.firstPrealertRecordedAt) return;
    const doneMask = progress.doneMask | (1 << (step - 1)) | (progress.firstPrealertRecordedAt ? 4 : 0);
    const deferredMask = progress.firstPrealertRecordedAt ? 0 : progress.deferredMask;
    void save({ doneMask, deferredMask: deferredMask as 0 | 4, status: (doneMask | deferredMask) === 15 ? 'completed' : 'in_progress' });
  };
  const paused = progress?.status === 'paused' || progress?.status === 'skipped';
  return <section aria-label="會員四步教學" className="space-y-4"><h1 className="text-2xl font-bold">物流教學</h1><p><UiText id="copy.c0c0da5f3613daf5740e" fallback={"教學可跳過或稍後繼續；看完教學不代表已預報、付款或收貨。"} /></p><Button variant="outline" onClick={() => navigate('/dashboard')}>返回會員中心</Button>
    <LogisticsTutorialContent step={step} />
    <RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} pending={read.pending} failureKind={read.failureKind} resourceLabel="教學進度" onRetryRead={read.reload} resetKey={read.key}>
      {progress && <><ol className="flex flex-wrap gap-4">{['會員與收件格式', '必要服務說明', '預報包裹', '通知與集運'].map((label, index) => <li key={label}>{index + 1}. {label}：{(progress.deferredMask & (1 << index)) !== 0 && !progress.firstPrealertRecordedAt ? '稍後處理' : (completed & (1 << index)) !== 0 ? '已了解' : '尚未完成'}</li>)}</ol>
      {progress.status === 'completed' ? <p role="status">{progress.firstPrealertRecordedAt ? '教學已看完，已有已確認預報紀錄。' : '教學已看完，尚未確認預報。'}</p> : paused ? <p><UiText id="copy.8d4fec16a49b97d693e2" fallback={"教學已暫停／跳過，可繼續學習。"} /></p> : <><h2 className="font-bold">步驟 {step}</h2>{step === 1 ? <MemberWarehouseShareCard memberNo={user?.memberNo} memberReady={user?.id === read.scope.accountId} /> : step === 2 ? <div><p><UiText id="copy.c9e587c6efea287f96c5" fallback={"請如實預報商品；費用以實際量測與打包核對為準，運送時間仍需確認。"} /></p><a href="/news">查看目前服務公告</a></div> : step === 3 ? <div><p><UiText id="copy.045310bedc9f9b82504f" fallback={"請確認預報紀錄。只開啟表單、填寫資料或上傳照片，還不算送出預報。"} /></p><Button onClick={() => navigate('/dashboard/packages?prealert=1')}>前往預報</Button><Button variant="outline" onClick={() => void read.reload()}>核對預報紀錄</Button>{!progress.firstPrealertRecordedAt && <Button disabled={state !== 'idle'} variant="outline" onClick={() => { const doneMask = progress.doneMask & ~4; void save({ doneMask, deferredMask: 4, status: (doneMask | 4) === 15 ? 'completed' : 'in_progress' }); }}>已了解，稍後預報</Button>}</div> : <div><p><UiText id="copy.0acc4defdb6bab67255a" fallback={"包裹到倉可集運後，請選擇同倉包裹並確認狀態。通知標為已讀，不代表 LINE 已送達；App 推播通知尚未啟用。"} /></p><Button variant="outline" onClick={() => navigate('/dashboard/notifications')}>查看通知</Button><Button variant="outline" onClick={() => navigate('/dashboard/packages?quickFilter=ready_to_ship')}>查看可集運包裹</Button></div>}<Button disabled={state !== 'idle' || step === 3 && !progress.firstPrealertRecordedAt} onClick={completeStep}>已了解</Button></>}
      <div className="flex flex-wrap gap-2">{paused ? <Button disabled={state !== 'idle'} onClick={() => void save({ status: 'in_progress' })}>恢復教學</Button> : progress.status !== 'completed' && <><Button disabled={state !== 'idle'} variant="outline" onClick={() => void save({ status: 'paused' })}>稍後繼續</Button><Button disabled={state !== 'idle'} variant="outline" onClick={() => void save({ status: 'skipped' })}>跳過教學</Button></>}<Button disabled={state !== 'idle'} variant="outline" onClick={() => setReplay(true)}>重新查看教學</Button>{replay && <><p><UiText id="copy.d537017d3fb8ed9bcacc" fallback={"重新查看會重設教學進度。"} /></p><Button disabled={state !== 'idle'} onClick={() => void save({ doneMask: 0, deferredMask: 0, status: 'in_progress' })}>確認重新查看</Button><Button variant="outline" onClick={() => setReplay(false)}>取消</Button></>}</div></>}
    </RecoverableSection>{state === 'unknown' && <Button variant="outline" disabled={read.pending} onClick={() => void confirmRead()}>重新讀取教學進度</Button>}<p role="status" aria-live="polite">{notice?.key === read.key ? notice.text : state === 'saving' ? '正在保存教學進度…' : ''}</p>
  </section>;
}
export function MemberOnboardingPage() { return <UserDashboardLayout><MemberOnboardingContent /></UserDashboardLayout>; }
export default MemberOnboardingPage;
