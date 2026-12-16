import { UiText } from "@/components/UiText";
import { useState } from 'react';
import { useLocation } from 'wouter';
import { Streamdown } from 'streamdown';
import { trpc } from '@/lib/trpc';
import { Button } from '@/components/ui/button';
import { RecoverableSection } from '@/components/RecoverableSection';
import { HomeAnnouncementContent, useActiveWHAnnouncement } from '@/components/HomeAnnouncement';
import { useWHRead } from '@/lib/v402WH/useWHRead';
import SEOHead from '@/components/SEOHead';
function CurrentAnnouncement() {
  const utils = trpc.useUtils();
  const read = useWHRead('public.setting:announcement', () => utils.client.public.setting.query({ key: 'announcement' }));
  const announcement = useActiveWHAnnouncement(read.value?.value);
  return <section aria-label="目前服務公告" className="rounded-xl border bg-white p-4 mb-8"><h2 className="text-xl font-bold mb-3">目前服務公告</h2><RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} pending={read.pending} failureKind={read.failureKind} onRetryRead={read.reload} resourceLabel="服務公告" resetKey={read.key}>{announcement ? <HomeAnnouncementContent announcement={announcement} /> : read.hasConfirmedData && <p>目前沒有有效服務公告。</p>}</RecoverableSection><p className="mt-3 text-sm"><UiText id="copy.f5430ed45724e16f1ffa" fallback={"三天暫停僅影響首頁自動顯示；此處仍可查閱有效公告，關閉不代表規則同意。"} /></p></section>;
}
function NewsList({ page, select }: { page: number; select: (id: number) => void }) {
  const utils = trpc.useUtils(); const read = useWHRead(`public.news.list:${page}:10`, () => utils.client.public.news.list.query({ page, limit: 10 }));
  return <RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} pending={read.pending} failureKind={read.failureKind} onRetryRead={read.reload} resourceLabel="最新消息" resetKey={read.key}>{read.value?.data.map(item => <article key={item.id} className="rounded-xl border p-4 space-y-2"><h2 className="font-bold">{item.isImportant && '重要消息：'}{item.title}</h2><p className="text-sm">{new Date(item.createdAt).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })}</p><p>{item.content.replace(/<[^>]*>/g, '').slice(0, 120)}</p><Button variant="outline" onClick={() => select(item.id)}>閱讀：{item.title}</Button></article>)}{read.hasConfirmedData && read.value?.data.length === 0 && <p>暫無最新消息。</p>}</RecoverableSection>;
}
function NewsDetail({ id }: { id: number }) {
  const utils = trpc.useUtils(); const read = useWHRead(`public.news.detail:${id}`, () => utils.client.public.news.getById.query({ id }));
  return <RecoverableSection phase={read.hasConfirmedData ? 'refresh' : 'initial'} hasConfirmedData={read.hasConfirmedData} pending={read.pending} failureKind={read.failureKind} onRetryRead={read.reload} resourceLabel="消息內容" resetKey={read.key}>{read.value && <><h1 className="text-3xl font-bold mb-4">{read.value.title}</h1><p className="text-sm text-muted-foreground mb-6">{new Date(read.value.createdAt).toLocaleDateString('zh-TW', { timeZone: 'Asia/Taipei' })}</p><div className="prose max-w-none"><Streamdown>{read.value.content}</Streamdown></div></>}</RecoverableSection>;
}
export default function News() {
  const [, navigate] = useLocation(); const [page, setPage] = useState(1); const [selectedId, setSelectedId] = useState<number | null>(null);
  return <div className="min-h-screen bg-background"><SEOHead title="最新消息 | 小跑豬海運" description="小跑豬海運服務公告與消息" /><nav className="sticky top-0 border-b bg-background"><div className="container flex min-h-16 items-center gap-4"><Button variant="ghost" onClick={() => selectedId === null ? navigate('/') : setSelectedId(null)}>{selectedId === null ? '返回首頁' : '返回列表'}</Button><span className="font-bold">最新消息</span></div></nav><main className="container max-w-3xl py-8 space-y-4"><CurrentAnnouncement />{selectedId === null ? <><h1 className="text-3xl font-bold">最新消息</h1><NewsList key={page} page={page} select={setSelectedId} /><div className="flex gap-3"><Button variant="outline" disabled={page === 1} onClick={() => setPage(p => p - 1)}>上一頁</Button><span>第 {page} 頁</span><Button variant="outline" onClick={() => setPage(p => p + 1)}>下一頁</Button></div></> : <NewsDetail key={selectedId} id={selectedId} />}</main></div>;
}
