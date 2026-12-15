export const LINE_OFFICIAL_URL = 'https://lin.ee/Z7Tv87f';
/** Mount INSIDE the active content: Radix modal mode disables pointer/focus outside.
 * Native <dialog> also has a browser top-layer, which no root z-index can overtake. */
export function findLineModalHost(doc: Document): HTMLElement | null {
  const candidates = Array.from(doc.querySelectorAll<HTMLElement>('dialog[open], [role="dialog"], [role="alertdialog"], [data-slot="sheet-content"], [data-slot="drawer-content"]'));
  const visible = candidates.filter(node => {
    const css = doc.defaultView?.getComputedStyle(node);
    return node.isConnected && node.getAttribute('data-state') !== 'closed' && !node.closest('[hidden], [inert], [aria-hidden="true"], [data-state="closed"]') && css?.display !== 'none' && css?.visibility !== 'hidden' && css?.visibility !== 'collapse' && node.getClientRects().length > 0;
  });
  const deepest = visible.filter(node => !visible.some(other => other !== node && node.contains(other)));
  // Top-layer dialogs win, then highest stacking layer, then latest DOM portal.
  return deepest.sort((a, b) => Number(a.matches('dialog[open]')) - Number(b.matches('dialog[open]')) || (Number.parseInt(doc.defaultView?.getComputedStyle(a).zIndex ?? '0') || 0) - (Number.parseInt(doc.defaultView?.getComputedStyle(b).zIndex ?? '0') || 0)).at(-1) ?? null;
}
/** Resolve the actual nearest fixed containing block, including host ancestors. */
export function lineModalFixedContainingBlock(host: HTMLElement): HTMLElement | null {
  const doc = host.ownerDocument;
  for (let node: HTMLElement | null = host; node; node = node.parentElement) {
    const css = doc.defaultView?.getComputedStyle(node);
    if (css && ([css.transform, css.translate, css.rotate, css.scale, css.perspective, css.filter, css.backdropFilter].some(value => value && value !== 'none') || /(?:layout|paint|strict|content)/.test(css.contain) || /(?:transform|translate|rotate|scale|perspective|filter)/.test(css.willChange))) return node;
  }
  return null;
}
/** A translated Radix content establishes a containing block for fixed children.
 * Keep device geometry in viewport coordinates; only convert the portal's CSS offset. */
export function lineModalFixedOrigin(host: HTMLElement): { x: number; y: number } {
  const node = lineModalFixedContainingBlock(host);
  if (!node) return { x: 0, y: 0 };
  const rect = node.getBoundingClientRect();
  return { x: rect.left + node.clientLeft - node.scrollLeft, y: rect.top + node.clientTop - node.scrollTop };
}
export type WebLineDock = { edge: 'left' | 'right'; ratio: number; hidden: boolean };
export function webLineDrop(x: number, y: number, width: number, minY: number, maxY: number): WebLineDock {
  const edge = x + 32 < width / 2 ? 'left' : 'right';
  return { edge, hidden: x <= 20 || x >= width - 84, ratio: maxY <= minY ? 0 : Math.max(0, Math.min(1, (y - minY) / (maxY - minY))) };
}
