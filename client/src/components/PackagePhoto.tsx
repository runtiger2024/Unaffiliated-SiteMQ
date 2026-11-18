import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Package } from 'lucide-react';
import { BRAND_ASSETS, BRAND_PALETTE } from '@shared/brandVisuals';
import { nextPhotoCandidate, photoCandidates, warehousePhotoCandidates, type PackagePhotoCandidate, type PackagePhotoInput } from '@/lib/packagePhotoDisplay';
import { trpc } from '@/lib/trpc';
import { ImageLightbox } from './ImageLightbox';
import { imageDelivery } from '@/lib/imageDelivery';
import { getWebSession, isCurrentWebSession, subscribeWebSession } from '@/lib/v402W0/session';
export type PackagePhotoProps = { candidates: PackagePhotoCandidate[]; className?: string; expandable?: boolean; allowedClouds?: readonly string[] };
export function PackagePhoto(props: PackagePhotoProps) {
  // Observe only the existing auth cache; never issue a photo auth request.
  const { data: account } = trpc.auth.me.useQuery(undefined, { enabled: false });
  const scope = useSyncExternalStore(subscribeWebSession, getWebSession, getWebSession);
  const identity = JSON.stringify([scope.epoch, account?.id ?? null, account?.openId ?? null, props.candidates, props.expandable, props.allowedClouds]);
  return <PackagePhotoDisplay key={identity} {...props} />;
}
function PackagePhotoDisplay({ candidates, className = 'w-20', expandable = false, allowedClouds = [] }: PackagePhotoProps) {
  const [failed, setFailed] = useState<string[]>([]); const [derivedFailed, setDerivedFailed] = useState<string[]>([]); const [brandFailed, setBrandFailed] = useState(false); const [attempt, setAttempt] = useState(0); const [loadedUrl, setLoadedUrl] = useState<string | undefined>();
  const generation = useRef(0); const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; generation.current++; }; }, []);
  const turn = generation.current; const scope = getWebSession();
  const current = () => alive.current && turn === generation.current && isCurrentWebSession(scope);
  const candidate = nextPhotoCandidate(candidates, failed); const delivery = candidate ? imageDelivery(candidate.uri, 'thumb', allowedClouds) : null;
  const url = candidate && delivery ? derivedFailed.includes(candidate.uri) ? candidate.uri : delivery.deliveryUrl : undefined;
  const image = candidate ? <img key={`${candidate.kind}-${url}-${attempt}`} src={url} alt={candidate.caption} loading="lazy" className="w-full aspect-square object-cover rounded-lg border" onLoad={() => { if (current()) setLoadedUrl(url); }} onError={() => { if (!current()) return; generation.current++; setLoadedUrl(undefined); if (delivery?.derived && url !== candidate.uri) setDerivedFailed(previous => [...previous, candidate.uri]); else setFailed(previous => [...previous, candidate.uri]); }} /> : !brandFailed ? <img src={BRAND_ASSETS.emptyParcel} alt="無可顯示照片的包裹示意，非商品照片" className="w-full aspect-square object-contain rounded-lg" onError={() => { if (current()) setBrandFailed(true); }} /> : <div className="aspect-square flex items-center justify-center rounded-lg"><Package aria-label="無可顯示照片" className="h-8 w-8" /></div>;
  return <figure className={`${className} shrink-0`} style={{ color: BRAND_PALETTE.blue, backgroundColor: candidate ? undefined : BRAND_PALETTE.creamSoft }} onClick={event => { if (expandable && candidate) event.stopPropagation(); }} onKeyDown={event => { if (expandable && candidate) event.stopPropagation(); }}>
    {expandable && candidate ? <ImageLightbox key={JSON.stringify(candidate)} candidate={candidate} allowedClouds={allowedClouds} successfulPreviewUrl={loadedUrl}>{image}</ImageLightbox> : image}
    <figcaption className="text-sm leading-6 mt-1 text-center">{candidate?.caption ?? (candidates.length ? '照片暫時無法載入' : '尚無照片')}</figcaption>
    {!!failed.length && <button type="button" className="min-h-11 w-full rounded-md border px-2 text-sm leading-6" onClick={event => { event.stopPropagation(); generation.current++; setFailed([]); setDerivedFailed([]); setBrandFailed(false); setLoadedUrl(undefined); setAttempt(previous => previous + 1); }}>重新載入照片</button>}
  </figure>;
}
/** Originals and thumbnails have no pairing ID; retain separate captions and actual files. */
export function PackagePhotoGroups({ item, allowedClouds }: { item: PackagePhotoInput; allowedClouds?: readonly string[] }) {
  const product = photoCandidates(item.productImages, 'product'); const warehouse = warehousePhotoCandidates(item);
  return <div key={JSON.stringify(item)} className="space-y-3">{[{ title: '商品照片', candidates: product, empty: '尚未提供商品照片' }, { title: '倉庫入庫照片', candidates: warehouse, empty: '倉庫尚未提供入庫照片' }].map(group => <section key={group.title} aria-label={group.title}><h4 className="text-sm font-medium mb-2">{group.title}</h4>{group.candidates.length ? <div className="flex flex-wrap gap-2">{group.candidates.map((candidate, index) => <PackagePhoto key={`${candidate.kind}-${candidate.uri}-${index}`} candidates={[candidate]} allowedClouds={allowedClouds} expandable className="w-24" />)}</div> : <p className="text-sm text-muted-foreground">{group.empty}</p>}</section>)}</div>;
}
