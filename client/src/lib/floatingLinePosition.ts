const BUTTON_SIZE = 64;
const DEFAULT_OFFSET = 72 + 24;
const QUOTE_FOOTER_CLEARANCE = 88;

export function floatingLinePosition(width: number, height: number, isQuotePage: boolean) {
  const clearance = isQuotePage ? QUOTE_FOOTER_CLEARANCE : 0;
  return {
    initialX: Math.max(0, width - DEFAULT_OFFSET),
    initialY: Math.max(0, height - DEFAULT_OFFSET - clearance),
    maxX: Math.max(0, width - BUTTON_SIZE),
    maxY: Math.max(0, height - BUTTON_SIZE - clearance),
  };
}

export function clampFloatingLinePosition(x: number, y: number, width: number, height: number, isQuotePage: boolean) {
  const bounds = floatingLinePosition(width, height, isQuotePage);
  return {
    x: Math.max(0, Math.min(bounds.maxX, x)),
    y: Math.max(0, Math.min(bounds.maxY, y)),
  };
}
