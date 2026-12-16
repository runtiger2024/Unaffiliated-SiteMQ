import { UiText } from "@/components/UiText";
import { useEffect, useMemo, useRef, useState } from 'react';
import { normalizeHomeAnnouncement, shouldShowHomeAnnouncement, isHomeAnnouncementActive, homeAnnouncementConfirmation, type AnnouncementBlock, type AnnouncementRun, type HomeAnnouncement as Announcement ,} from '@shared/homeAnnouncement';
import { BRAND_PALETTE as palette } from '@shared/brandVisuals';
import { getHomeAnnouncementSnoozeResult, snoozeHomeAnnouncementResult ,} from '@/lib/homeAnnouncementStore';
import { Dialog, DialogContent, DialogDescription, DialogTitle ,} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { imageDelivery } from '@/lib/imageDelivery';
import { useWHSession } from '@/lib/v402WH/useWHRead';

/** Exact first-line duplicate only. Stored text, AST, policy and revision remain untouched. */
export function announcementBodyBlocks(announcement: Announcement): readonly AnnouncementBlock[] {
  const blocks = announcement.rich?.body ?? [];
  const title = announcement.rich?.title.trim();
  const first = blocks[0];
  if (!title || first?.type !== 'paragraph') return blocks;
  const text = first.runs.map(run => run.text).join('');
  const line = text.match(/^[^\r\n]*(?:\r\n|\r|\n|$)/)?.[0] ?? '';
  if (line.trim() !== title) return blocks;
  let consumed = line.length;
  const remaining: AnnouncementRun[] = [];
  for (const run of first.runs) {
    const removed = Math.min(consumed, run.text.length);
    consumed -= removed;
    const rest = run.text.slice(removed);
    if (rest) remaining.push({ ...run, text: rest });
  }
  return remaining.some(run => run.text.trim()) ? [{ ...first, runs: remaining }, ...blocks.slice(1)] : blocks.slice(1);
}

export function announcementSummary(announcement: Announcement): string {
  if (announcement.rich?.summary) return announcement.rich.summary;
  if (!announcement.rich) return announcement.text;
  return announcementBodyBlocks(announcement).map(block => block.type === 'bullet'
    ? block.items.map(runs => runs.map(run => run.text).join('')).join('\n')
    : block.runs.map(run => run.text).join('')).join('\n');
}

export function useActiveWHAnnouncement(value: unknown) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    let timer: number | undefined;
    let disposed = false;
    const policy = value as { startsAt?: string | null; endsAt?: string | null ;} | null;
    const refresh = () => {
      if (disposed) return;
      const instant = Date.now();
      setNow(instant);
      const future = [policy?.startsAt, policy?.endsAt].filter((v): v is string => !!v).map(Date.parse).filter(v => Number.isFinite(v) && v > instant).sort((a, b) => a - b)[0];
      if (future !== undefined) timer = window.setTimeout(refresh, Math.min(2147483647, Math.max(1, future - instant)));
    };
    refresh();
    return () => {
      disposed = true;
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [value]);
  return useMemo(() => normalizeHomeAnnouncement(value, now), [value, now]);
}
function Runs({ runs }: { runs: readonly AnnouncementRun[] }) { return (<>{runs.map((run, index) => (<span key={index} style={{ fontSize: run.size, fontWeight: run.bold ? 700 : 400, color: run.color === 'blue' ? palette.blue : run.color === 'red' ? palette.red : palette.ink ,}}>{run.text}</span>))}</>); }
function AnnouncementPicture({ announcement, allowedClouds = [] ,}: { announcement: Announcement; allowedClouds?: readonly string[] ;}) {
  const [failed, setFailed] = useState(false); const [originalFallback, setOriginalFallback] = useState(false); const [zoomFailed, setZoomFailed] = useState(false); const [zoom, setZoom] = useState(false); const [original, setOriginal] = useState(false); const [attempt, setAttempt] = useState(0);
  const trigger = useRef<HTMLButtonElement>(null); const current = useRef('');
  const identity = `${announcement.version}:${announcement.imageUrl}:${attempt}`; current.current = identity;
  useEffect(() => { setFailed(false); setOriginalFallback(false); setZoomFailed(false); setZoom(false); setOriginal(false); }, [announcement.version, announcement.imageUrl]);
  if (!announcement.imageUrl) return null;
  const preview = imageDelivery(announcement.imageUrl, 'preview', allowedClouds); const large = imageDelivery(announcement.imageUrl, 'large', allowedClouds);
  const alt = announcement.rich?.imageAlt || '服務公告圖片'; const caption = announcement.rich?.imageCaption;
  const fallback = announcement.rich?.imageFallbackText || '公告圖片暫時無法顯示，請閱讀公告文字；如需圖片資訊，請聯絡客服。';
  return (<figure className="space-y-2">
    {failed ? (<><p role="alert" className="rounded-lg p-3" style={{ backgroundColor: palette.cream }}>{fallback}</p><Button variant="outline" onClick={() => { setFailed(false); setOriginalFallback(false); setAttempt(a => a + 1); }}>重新載入照片</Button></> ): (<button ref={trigger} type="button" className="min-h-12 w-full rounded-lg border p-2" aria-label={`放大公告圖片：${alt}`} onClick={() => { setZoomFailed(false); setOriginal(false); setZoom(true); }}><img key={identity} loading="lazy" src={originalFallback ? announcement.imageUrl : preview.deliveryUrl} alt={alt} onError={() => { if (current.current !== identity) return; if (preview.derived && !originalFallback) setOriginalFallback(true); else setFailed(true); }} className="max-h-64 w-full object-contain" /><span className="block py-2 text-sm" style={{ color: palette.blue }}>點擊放大圖片</span></button>)}
    {caption && (<figcaption className="text-sm leading-6">{caption}</figcaption>)}
    <Dialog open={zoom} onOpenChange={value => { setZoom(value); setAttempt(a => a + 1); }}>{zoom && (<DialogContent className="max-h-[90vh] overflow-auto sm:max-w-3xl" showCloseButton={false} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}><DialogTitle>{alt}</DialogTitle><DialogDescription>公告圖片放大檢視</DialogDescription>{zoomFailed ? (<><p role="alert"><UiText id="copy.05b071ceeef86163c6d8" fallback={"較大照片暫時無法載入，請閱讀公告文字。"} /></p>{!failed && (<img src={originalFallback ? announcement.imageUrl : preview.deliveryUrl} alt={alt} className="max-h-64 w-full object-contain" />)}</> ): (<img key={`${identity}:${original}`} src={original ? announcement.imageUrl : large.deliveryUrl} alt={alt} className="max-h-[65vh] w-full object-contain" onError={() => { if (current.current === identity) setZoomFailed(true); }} />)}{caption && <p>{caption}</p>}<Button variant="outline" onClick={() => { setZoomFailed(false); setAttempt(a => a + 1); }}>重新載入大圖</Button><Button variant="outline" onClick={() => { setOriginal(true); setZoomFailed(false); }}>查看原始照片</Button><Button onClick={() => { setZoom(false); setAttempt(a => a + 1); }}>返回公告</Button></DialogContent>)}</Dialog>
  </figure>);
}
export function HomeAnnouncementContent({ announcement, summary = false, headingVisible = false, allowedClouds = [] ,}: { announcement: Announcement; summary?: boolean; headingVisible?: boolean; allowedClouds?: readonly string[] ;}) {
  const scope = useWHSession(); const rich = announcement.rich; const blocks = announcementBodyBlocks(announcement).filter(block => !summary || block.type === 'important'); const strategy = homeAnnouncementConfirmation(announcement); const preview = announcementSummary(announcement);
  return (<div className="space-y-4 whitespace-pre-wrap break-words leading-relaxed" style={{ color: palette.ink }}>{!headingVisible && <>{strategy.importanceLabel !== rich?.title && <p className="font-bold">{strategy.importanceLabel}</p>}{rich?.title && (<h3 className="text-xl font-bold" style={{ color: palette.blue }}>{rich.title}</h3>)}</>}{summary && rich && (<p>{preview.slice(0, 160)}{preview.length > 160 ? '…' : ''}</p>)}<AnnouncementPicture key={scope.epoch} announcement={announcement} allowedClouds={allowedClouds} />{rich ? (blocks.map((block, index) => block.type === 'bullet' ? (<ul key={index} className="list-disc space-y-2 pl-6">{block.items.map((item, itemIndex) => (<li key={itemIndex}><Runs runs={item} /></li>))}</ul> ): block.type === 'important' ? (<aside key={index} className="rounded-lg border-l-4 p-3" style={{ backgroundColor: palette.cream, borderColor: palette.blue ,}}><strong className="mb-2 block">重要提醒</strong><p><Runs runs={block.runs} /></p></aside> ): (<p key={index}><Runs runs={block.runs} /></p>) )
      ): (<p>{summary && announcement.text.length > 200 ? `${announcement.text.slice(0, 200)}…` : announcement.text}</p>)}{strategy.actionKind !== 'none' && (<a className="inline-flex min-h-12 items-center rounded border px-4 text-primary" href={strategy.actionKind === 'service_info' ? '/news' : 'https://lin.ee/Z7Tv87f'} target={strategy.actionKind === 'support' ? '_blank' : undefined} rel={strategy.actionKind === 'support' ? 'noopener noreferrer' : undefined}>{strategy.actionLabel}</a>)}</div>);
}
export function HomeAnnouncement({ value }: { value: unknown }) {
  const announcement = useActiveWHAnnouncement(value); const [open, setOpen] = useState(false); const [full, setFull] = useState(false); const [error, setError] = useState('');
  const entry = useRef<HTMLButtonElement>(null); const close = useRef<HTMLButtonElement>(null); const checkedVersion = useRef<string | null>(null);
  const alive = useRef(true); const currentVersion = useRef<string | null>(null); currentVersion.current = announcement?.version ?? null;
  useEffect(() => { alive.current = true; return () => { alive.current = false; currentVersion.current = null; }; }, []);
  const current = () => alive.current && !!announcement && currentVersion.current === announcement.version && isHomeAnnouncementActive(announcement);
  useEffect(() => { if (!announcement) { setOpen(false); checkedVersion.current = null; return; } if (checkedVersion.current === announcement.version) return; checkedVersion.current = announcement.version; setFull(false); const result = getHomeAnnouncementSnoozeResult(); setError(result.ok ? '' : result.message); setOpen(shouldShowHomeAnnouncement(announcement, result.snooze)); }, [announcement?.version]);
  if (!announcement || !isHomeAnnouncementActive(announcement)) return null;
  const strategy = homeAnnouncementConfirmation(announcement); const summary = announcementSummary(announcement).slice(0, 120) || '有新的服務圖片公告，請開啟查看。'; const title = announcement.rich?.title || strategy.importanceLabel;
  return (<section aria-label="服務公告" className="rounded-xl border px-4 py-3" style={{ backgroundColor: palette.creamSoft, borderColor: palette.border, color: palette.ink ,}}><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0 flex-1"><p className="font-bold" style={{ color: palette.blue }}>{title === strategy.importanceLabel ? title : `${strategy.importanceLabel}：${title}`}</p><p className="line-clamp-2 text-sm leading-6">{summary}</p></div><Button ref={entry} variant="outline" className="min-h-12" onClick={() => { if (current()) { setFull(false); setOpen(true); } }}>查看公告</Button></div>
    <Dialog open={open} onOpenChange={value => { if (current()) setOpen(value); }}><DialogContent showCloseButton={false} className="max-h-[90vh] overflow-y-auto sm:max-w-xl" onOpenAutoFocus={event => { event.preventDefault(); close.current?.focus(); }} onCloseAutoFocus={event => { event.preventDefault(); entry.current?.focus(); }}><DialogTitle className="whitespace-pre-wrap break-words" style={{ color: palette.blue }}>{title}</DialogTitle><DialogDescription>{title !== strategy.importanceLabel ? `${strategy.importanceLabel} · ` : ''}{full ? '完整服務訊息' : '服務訊息摘要與重要提醒'}</DialogDescription><HomeAnnouncementContent announcement={announcement} summary={!full} headingVisible /><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => { if (current()) setFull(v => !v); }}>{full ? '返回摘要' : '閱讀全文'}</Button>{strategy.canSnooze && (<Button variant="outline" onClick={() => { if (!current()) return; const result = snoozeHomeAnnouncementResult(announcement); if (result.ok) { setError(''); setOpen(false); } else setError(result.message); }}>三天內不再顯示</Button>)}<Button ref={close} onClick={() => { if (current()) setOpen(false); }}>知道了</Button></div></DialogContent></Dialog>{error && <p role="alert">{error}</p>}
  </section>);
}
