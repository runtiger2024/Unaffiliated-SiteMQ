import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from './ui/dialog';
import type { PackagePhotoCandidate } from '@/lib/packagePhotoDisplay';
import { imageDelivery } from '@/lib/imageDelivery';
import { getWebSession, isCurrentWebSession, subscribeWebSession } from '@/lib/v402W0/session';
export interface ImageLightboxProps { candidate: PackagePhotoCandidate; children: ReactNode; allowedClouds?: readonly string[]; successfulPreviewUrl?: string }
export function ImageLightbox(props: ImageLightboxProps) {
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  return <Lightbox key={JSON.stringify([scope.epoch, props.candidate, props.allowedClouds])} {...props} />;
}
function Lightbox({ candidate, children, allowedClouds = [], successfulPreviewUrl }: ImageLightboxProps) {
  const [open, setOpen] = useState(false); const [status, setStatus] = useState<'loading' | 'loaded' | 'error'>('loading'); const [attempt, setAttempt] = useState(0); const [original, setOriginal] = useState(false);
  const generation = useRef(0); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; generation.current++; }; }, []);
  const scope = getWebSession(); const turn = generation.current;
  const current = () => alive.current && isCurrentWebSession(scope) && turn === generation.current;
  const retry = (full: boolean) => { generation.current++; setOriginal(full); setStatus('loading'); setAttempt(previous => previous + 1); };
  const delivery = imageDelivery(candidate.uri, original ? 'original' : 'large', allowedClouds);
  const preview = imageDelivery(candidate.uri, 'thumb', allowedClouds);
  // Accept only a verified same-file list success, never a paired or unrelated URL.
  const samePreview = successfulPreviewUrl === preview.deliveryUrl || successfulPreviewUrl === candidate.uri ? successfulPreviewUrl : undefined;
  const description = candidate.kind === 'thumbnail' ? '這張是入庫縮圖，畫質以現有照片為準。' : '顯示已提供的照片完整畫面，不裁切；可按 Escape、關閉照片或點背景返回包裹。';
  return <Dialog open={open} onOpenChange={next => { generation.current++; setOpen(next); setStatus('loading'); setAttempt(0); setOriginal(false); }}>
    <DialogTrigger asChild><button type="button" className="block w-full rounded-lg cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2" aria-label={`放大${candidate.caption}`} onClick={event => event.stopPropagation()} onPointerDown={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>{children}</button></DialogTrigger>
    {open && <DialogContent showCloseButton={false} className="w-[calc(100vw-2rem)] max-w-5xl sm:max-w-5xl max-h-[calc(100dvh-2rem)] overflow-y-auto bg-background text-foreground text-sm leading-6" onClick={event => event.stopPropagation()} onEscapeKeyDown={event => event.stopPropagation()}>
      <div className="flex flex-wrap items-center justify-between gap-4"><DialogTitle>{candidate.caption}</DialogTitle><DialogClose asChild><button type="button" className="shrink-0 min-h-11 rounded-md border px-4 focus-visible:ring-2 focus-visible:ring-primary" aria-label="關閉照片返回包裹">關閉照片</button></DialogClose></div>
      <DialogDescription>{description}</DialogDescription>
      <div className="relative flex h-[60dvh] min-h-40 items-center justify-center rounded-lg bg-black/5" aria-busy={status === 'loading'}>
        {status === 'loading' && <div role="status" className="absolute inset-0 flex items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />照片載入中…</div>}
        {status === 'error' ? <div className="space-y-3 p-4 text-center">{samePreview && <img src={samePreview} alt={candidate.caption} className="max-h-[40dvh] w-full object-contain" />}<div role="alert"><p>{delivery.derived ? '較大照片暫時無法載入，您仍可返回查看包裹文字資料。' : '照片暫時無法載入，您仍可返回查看包裹文字資料。'}</p><button type="button" className="min-h-11 rounded-md border px-4 focus-visible:ring-2 focus-visible:ring-primary" onClick={() => retry(original)}>重新載入照片</button></div></div>
          : <img key={`${delivery.deliveryUrl}-${attempt}`} src={delivery.deliveryUrl} alt={candidate.caption} className={`h-full w-full object-contain ${status === 'loading' ? 'opacity-0' : ''}`} onLoad={() => { if (current()) setStatus('loaded'); }} onError={() => { if (current()) setStatus('error'); }} />}
      </div>
      {!original && <button type="button" className="min-h-11 rounded-md border px-4 focus-visible:ring-2 focus-visible:ring-primary" onClick={() => retry(true)}>查看原始照片</button>}
    </DialogContent>}
  </Dialog>;
}
