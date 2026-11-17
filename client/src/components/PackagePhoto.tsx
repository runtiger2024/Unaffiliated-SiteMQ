import { useState } from "react";
import { Package } from "lucide-react";
import { BRAND_ASSETS, BRAND_PALETTE } from "@shared/brandVisuals";
import { nextPhotoCandidate, photoCandidates, warehousePhotoCandidates, type PackagePhotoCandidate, type PackagePhotoInput } from "@/lib/packagePhotoDisplay";

export function PackagePhoto({ candidates, className = "w-20", expandable = false }: { candidates: PackagePhotoCandidate[]; className?: string; expandable?: boolean }) {
  const identity = candidates.map(candidate => candidate.uri).join("\n");
  const [failure, setFailure] = useState<{ identity: string; urls: string[] }>({ identity, urls: [] });
  const [brandFailed, setBrandFailed] = useState(false);
  const candidate = nextPhotoCandidate(candidates, failure.identity === identity ? failure.urls : []);
  const image = candidate ? <img src={candidate.uri} alt={candidate.caption} loading="lazy" className="w-full aspect-square object-cover rounded-lg border" onError={() => setFailure(previous => ({ identity, urls: [...(previous.identity === identity ? previous.urls : []), candidate.uri] }))} /> : !brandFailed ? <img src={BRAND_ASSETS.emptyParcel} alt="無可顯示照片的包裹示意，非商品照片" className="w-full aspect-square object-contain rounded-lg" onError={() => setBrandFailed(true)} /> : <div className="aspect-square flex items-center justify-center rounded-lg"><Package aria-label="無可顯示照片" className="h-8 w-8" /></div>;
  return <figure className={`${className} shrink-0`} style={{ color: BRAND_PALETTE.blue, backgroundColor: candidate ? undefined : BRAND_PALETTE.creamSoft }}>
    {expandable && candidate ? <a href={candidate.uri} target="_blank" rel="noopener noreferrer" aria-label={`開啟${candidate.caption}`} onClick={event => event.stopPropagation()}>{image}</a> : image}
    <figcaption className="text-xs mt-1 text-center">{candidate?.caption ?? (candidates.length ? "照片暫時無法載入" : "尚無照片")}</figcaption>
  </figure>;
}

/** Originals and thumbnails have no pairing ID: show each separately and retain its own caption. */
export function PackagePhotoGroups({ item }: { item: PackagePhotoInput }) {
  const product = photoCandidates(item.productImages, "product");
  const warehouse = warehousePhotoCandidates(item);
  return <div className="space-y-3">{[{ title: "商品照片", candidates: product, empty: "尚未提供商品照片" }, { title: "倉庫入庫照片", candidates: warehouse, empty: "倉庫尚未提供入庫照片" }].map(group => <section key={group.title} aria-label={group.title}><h4 className="text-sm font-medium mb-2">{group.title}</h4>{group.candidates.length ? <div className="flex flex-wrap gap-2">{group.candidates.map((candidate, index) => <PackagePhoto key={`${candidate.kind}-${candidate.uri}-${index}`} candidates={[candidate]} expandable className="w-24" />)}</div> : <p className="text-sm text-muted-foreground">{group.empty}</p>}</section>)}</div>;
}
