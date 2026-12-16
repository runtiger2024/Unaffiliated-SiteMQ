import { AdminRuleHelp } from "./AdminWorkspaces";
import { UiText } from "@/components/UiText";
import { useState } from 'react';
import { trpc } from '@/lib/trpc';
import { useWHRead, useWHSession } from '@/lib/v402WH/useWHRead';
import { adminRankingRequest, parseAdminRanking, type AdminRankingRequest } from '@/lib/adminCoinRanking';
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table';
import { BRAND_ASSETS } from '@shared/brandVisuals';
import { useCoinAdminPullRefresh } from '@/components/CoinOperationsAdmin';
export function AdminCoinRankingPanel() {
  const scope = useWHSession();
  return <AdminCoinRankingContent key={`${scope.accountId}:${scope.epoch}`} />;
}
function AdminCoinRankingContent() {
  const [kind, setKind] = useState<AdminRankingRequest['kind']>('wealth');
  const [period, setPeriod] = useState<AdminRankingRequest['period']>('month');
  const [page, setPage] = useState(1);
  const utils = trpc.useUtils();
  const request = adminRankingRequest(kind, period, page);
  const ranking = useWHRead('coin-ranking:' + JSON.stringify(request), async () => parseAdminRanking(await utils.client.piggyCoins.ranking.query(request), request));
  const pull = useCoinAdminPullRefresh(ranking.reload, ranking.pending);
  const data = !ranking.pending && !ranking.failureKind && ranking.isCurrent() ? ranking.value : undefined;
  return <Card {...pull.handlers}>
    <CardHeader><CardTitle className="text-lg">榜單核對</CardTitle><CardDescription><UiText id="copy.43adbca7538a126e0d12" fallback={"依原帳本與完成事件唯讀核算；不發放獎勵、不調整會員資格。"} /></CardDescription></CardHeader>
    <CardContent className="space-y-4">
      <AdminRuleHelp title="榜單核對規則"><p className="text-sm"><UiText id="copy.d76b928e10396e30a49c" fallback={"月榜及週榜採台灣時間，週一 00:00 起算；同分先達成者在前，同秒以穩定識別排序，不並列。金銀銅僅表示本次前三名，不提供永久資格或回饋倍率。"} /></p></AdminRuleHelp>
      <Tabs value={kind} onValueChange={value => { setKind(value as AdminRankingRequest['kind']); setPage(1); }}><TabsList><TabsTrigger value="wealth">小豬幣排行</TabsTrigger><TabsTrigger value="ambassador">推廣大使排行</TabsTrigger></TabsList></Tabs>
      <Tabs value={period} onValueChange={value => { setPeriod(value as AdminRankingRequest['period']); setPage(1); }}><TabsList><TabsTrigger value="all">總榜</TabsTrigger><TabsTrigger value="month">本月榜</TabsTrigger><TabsTrigger value="week">本週榜</TabsTrigger></TabsList></Tabs>
      <p className="text-sm">{period === 'week' ? `週起日：${request.week}` : period === 'month' ? `月份：${request.month}` : '小豬幣總榜依可用餘額'} · 台灣時間</p>
      <Button variant="outline" disabled={ranking.pending} onClick={() => void ranking.reload()}>重新讀取榜單</Button>
      {ranking.pending && <p role="status">讀取榜單中…</p>}
      {ranking.failureKind && <p role="alert"><UiText id="copy.fb6fce165478df1c6a9d" fallback={"榜單讀取未確認，請重新讀取；不顯示過期資料。"} /></p>}
      <p className="text-sm" role="status" aria-live="polite">{pull.status}</p>
      {data && <><Table><TableHeader><TableRow><TableHead>名次</TableHead><TableHead>安全頭像</TableHead><TableHead>打碼會員編號</TableHead><TableHead>{kind === 'ambassador' ? '直接推薦人數' : '小豬幣'}</TableHead></TableRow></TableHeader><TableBody>{data.items.map(entry => <TableRow key={entry.rank}><TableCell>{entry.rank}</TableCell><TableCell><Avatar><AvatarImage src={entry.avatarUrl ?? undefined} alt="會員安全 LINE 頭像" referrerPolicy="no-referrer" /><AvatarFallback><img src={BRAND_ASSETS.logo} alt="小跑豬預設頭像" /></AvatarFallback></Avatar></TableCell><TableCell>{entry.memberNo}</TableCell><TableCell>{entry.value.toLocaleString('zh-TW')}</TableCell></TableRow>)}</TableBody></Table>
      {!data.items.length && <p>目前沒有榜單紀錄。</p>}
      <div className="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 border-t bg-background p-3"><Button variant="outline" disabled={page <= 1 || ranking.pending} onClick={() => setPage(value => value - 1)}>上一頁</Button><span>第 {page} 頁，共 {data.total.toLocaleString('zh-TW')} 筆</span><Button variant="outline" disabled={page * request.pageSize >= data.total || ranking.pending} onClick={() => setPage(value => value + 1)}>下一頁</Button></div></>}
    </CardContent>
  </Card>;
}
