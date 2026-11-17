import { useEffect, useMemo, useRef, useState } from "react";
import { normalizeHomeAnnouncement, shouldShowHomeAnnouncement, type AnnouncementRun, type HomeAnnouncement as Announcement } from "@shared/homeAnnouncement";
import { BRAND_PALETTE as palette } from "@shared/brandVisuals";
import { getHomeAnnouncementSnooze, snoozeHomeAnnouncement } from "@/lib/homeAnnouncementStore";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

function Runs({ runs }: { runs: readonly AnnouncementRun[] }) {
  return <>{runs.map((run, index) => <span key={index} style={{ fontSize: run.size, fontWeight: run.bold ? 700 : 400, color: run.color === "blue" ? palette.blue : run.color === "red" ? palette.red : palette.ink }}>{run.text}</span>)}</>;
}
function AnnouncementPicture({ announcement }: { announcement: Announcement }) {
  const [failed, setFailed] = useState(false);
  const [zoomFailed, setZoomFailed] = useState(false);
  const [zoom, setZoom] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => { setFailed(false); setZoomFailed(false); setZoom(false); }, [announcement.version, announcement.imageUrl]);
  if (!announcement.imageUrl) return null;
  const alt = announcement.rich?.imageAlt || "服務公告圖片";
  const caption = announcement.rich?.imageCaption;
  const fallback = announcement.rich?.imageFallbackText || "公告圖片暫時無法顯示，請閱讀公告文字；如需圖片資訊，請聯絡客服。";
  return <figure className="space-y-2">
    {failed ? <p role="alert" className="rounded-lg p-3" style={{ backgroundColor: palette.cream }}>{fallback}</p> : <button ref={trigger} type="button" className="min-h-12 w-full rounded-lg border p-2" aria-label={`放大公告圖片：${alt}`} onClick={() => { setZoomFailed(false); setZoom(true); }}><img src={announcement.imageUrl} alt={alt} onError={() => setFailed(true)} className="max-h-64 w-full object-contain" /><span className="block py-2 text-sm" style={{ color: palette.blue }}>點擊放大圖片</span></button>}
    {caption ? <figcaption className="text-sm leading-6">{caption}</figcaption> : null}
    <Dialog open={zoom} onOpenChange={setZoom}><DialogContent className="max-h-[90vh] overflow-auto sm:max-w-3xl" showCloseButton={false} onCloseAutoFocus={event => { event.preventDefault(); trigger.current?.focus(); }}><DialogTitle>{alt}</DialogTitle><DialogDescription>公告圖片放大檢視</DialogDescription>{zoomFailed ? <p role="alert">{fallback}</p> : <img src={announcement.imageUrl} alt={alt} className="max-h-[65vh] w-full object-contain" onError={() => setZoomFailed(true)} />}{caption ? <p>{caption}</p> : null}<Button onClick={() => setZoom(false)}>返回公告</Button></DialogContent></Dialog>
  </figure>;
}
/** Shared customer/admin preview renderer; no raw HTML, URLs as nodes or arbitrary CSS input. */
export function HomeAnnouncementContent({ announcement, summary = false }: { announcement: Announcement; summary?: boolean }) {
  const rich = announcement.rich;
  const blocks = rich?.body.filter(block => !summary || block.type === "important") ?? [];
  return <div className="space-y-4 whitespace-pre-wrap break-words leading-relaxed" style={{ color: palette.ink }}>
    {rich?.title ? <h3 className="text-xl font-bold" style={{ color: palette.blue }}>{rich.title}</h3> : null}
    {summary && rich ? <p>{rich.summary || `${announcement.text.slice(0, 160)}${announcement.text.length > 160 ? "…" : ""}`}</p> : null}
    <AnnouncementPicture announcement={announcement} />
    {rich ? blocks.map((block, index) => block.type === "bullet" ? <ul key={index} className="list-disc space-y-2 pl-6">{block.items.map((item, itemIndex) => <li key={itemIndex}><Runs runs={item} /></li>)}</ul> : block.type === "important" ? <aside key={index} className="rounded-lg border-l-4 p-3" style={{ backgroundColor: palette.cream, borderColor: palette.blue }}><strong className="mb-2 block">重要提醒</strong><p><Runs runs={block.runs} /></p></aside> : <p key={index}><Runs runs={block.runs} /></p>) : <p>{summary && announcement.text.length > 200 ? `${announcement.text.slice(0, 200)}…` : announcement.text}</p>}
  </div>;
}
export function HomeAnnouncement({ value }: { value: unknown }) {
  const announcement = useMemo(() => normalizeHomeAnnouncement(value), [value]);
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  const checkedVersion = useRef<string | null>(null);
  useEffect(() => {
    if (!announcement) { setOpen(false); checkedVersion.current = null; return; }
    if (checkedVersion.current === announcement.version) return;
    checkedVersion.current = announcement.version;
    setFull(false);
    setOpen(shouldShowHomeAnnouncement(announcement, getHomeAnnouncementSnooze()));
    // Only home component entry / a changed content version checks storage. No window-focus listener.
  }, [announcement?.version]);
  if (!announcement) return null;
  const summary = announcement.rich?.summary || announcement.text.slice(0, 120) || "有新的服務圖片公告，請開啟查看。";
  return <section aria-label="服務公告" className="rounded-xl border px-4 py-3" style={{ backgroundColor: palette.creamSoft, borderColor: palette.border, color: palette.ink }}>
    <div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0 flex-1"><p className="font-bold" style={{ color: palette.blue }}>{announcement.rich?.title || "服務公告"}</p><p className="line-clamp-2 text-sm leading-6">{summary}</p></div><Button ref={entry} variant="outline" className="min-h-12" onClick={() => { setFull(false); setOpen(true); }}>查看公告</Button></div>
    <Dialog open={open} onOpenChange={setOpen}><DialogContent showCloseButton={false} className="max-h-[90vh] overflow-y-auto sm:max-w-xl" onOpenAutoFocus={event => { event.preventDefault(); close.current?.focus(); }} onCloseAutoFocus={event => { event.preventDefault(); entry.current?.focus(); }}>
      <DialogTitle>服務公告</DialogTitle><DialogDescription>{full ? "完整服務訊息" : "服務訊息摘要與重要提醒"}</DialogDescription>
      <HomeAnnouncementContent announcement={announcement} summary={!full} />
      <div className="flex flex-wrap gap-2">{!full ? <Button variant="outline" className="min-h-12" onClick={() => setFull(true)}>閱讀全文</Button> : <Button variant="outline" className="min-h-12" onClick={() => setFull(false)}>返回摘要</Button>}<Button variant="outline" className="min-h-12" onClick={() => { snoozeHomeAnnouncement(announcement); setOpen(false); }}>三天內不再顯示</Button><Button ref={close} className="min-h-12" onClick={() => setOpen(false)}>知道了</Button></div>
    </DialogContent></Dialog>
  </section>;
}
