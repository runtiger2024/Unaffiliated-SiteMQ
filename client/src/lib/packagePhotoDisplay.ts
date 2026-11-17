export type PackagePhotoKind = "product" | "warehouse" | "thumbnail";
export type PackagePhotoCandidate = { uri: string; kind: PackagePhotoKind; caption: string };
export type PackagePhotoInput = { productImages?: unknown; warehouseImages?: unknown; warehouseThumbnails?: unknown };

/** Display-only: never amend stored arrays, pair unrelated images, or query another product. */
export function httpProductUrl(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  try { const url = new URL(value.trim()); return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.toString() : null; } catch { return null; }
}
export function validPhotoUrls(value: unknown): string[] {
  return Array.isArray(value) ? Array.from(new Set(value.map(httpProductUrl).filter((url): url is string => !!url))) : [];
}
const captions: Record<PackagePhotoKind, string> = { product: "商品照片", warehouse: "倉庫入庫照片", thumbnail: "倉庫入庫縮圖" };
export function photoCandidates(value: unknown, kind: PackagePhotoKind): PackagePhotoCandidate[] {
  return validPhotoUrls(value).map(uri => ({ uri, kind, caption: captions[kind] }));
}
export function packagePhotoCandidates(item: PackagePhotoInput): PackagePhotoCandidate[] {
  const all = [...photoCandidates(item.productImages, "product"), ...photoCandidates(item.warehouseImages, "warehouse"), ...photoCandidates(item.warehouseThumbnails, "thumbnail")];
  return all.filter((candidate, index) => all.findIndex(other => other.uri === candidate.uri) === index);
}
export function warehousePhotoCandidates(item: PackagePhotoInput): PackagePhotoCandidate[] {
  return [...photoCandidates(item.warehouseImages, "warehouse"), ...photoCandidates(item.warehouseThumbnails, "thumbnail")];
}
/** A failure only advances the candidate list. Successful loading does not prove product identity. */
export function nextPhotoCandidate(candidates: PackagePhotoCandidate[], failed: readonly string[]): PackagePhotoCandidate | null {
  return candidates.find(candidate => !failed.includes(candidate.uri)) ?? null;
}
