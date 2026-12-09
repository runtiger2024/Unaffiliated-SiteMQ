import { BarcodeFormat, BitArray, DecodeHintType, MultiFormatOneDReader } from "@zxing/library";

export type LinearRaster = { width: number; height: number; data: Uint8ClampedArray };
export const LINEAR_SCAN_BUDGET = Object.freeze({ samples: 12_000_000, rows: 900, offsets: 65 });
export const LINEAR_FORMATS = Object.freeze([
  BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.CODE_93,
  BarcodeFormat.ITF, BarcodeFormat.CODABAR, BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
]);
/** Native-resolution scanlines: no whole-photo shrinking, rotation copies, or URL interpretation. */
export function decodeLinearPhoto(image: LinearRaster, record: (raw: string, format: string) => void): void {
  const hints = new Map<DecodeHintType, unknown>([
    [DecodeHintType.POSSIBLE_FORMATS, Array.from(LINEAR_FORMATS)],
    [DecodeHintType.ALLOWED_LENGTHS, Array.from({ length: 17 }, (_, i) => 8 + i * 2)],
  ]);
  const reader = new MultiFormatOneDReader(hints);
  const evidence = new Map<string, Set<number>>();
  let samples = 0, rows = 0;
  // Fast cardinal directions first, then bounded 15-degree deskew coverage.
  for (const degrees of [0, 90, 15, 165, 30, 150, 45, 135, 60, 120, 75, 105]) {
    const angle = degrees * Math.PI / 180, dx = Math.cos(angle), dy = Math.sin(angle);
    const nx = -dy, ny = dx, span = Math.abs(nx) * (image.width - 1) + Math.abs(ny) * (image.height - 1);
    for (let index = 0; index < LINEAR_SCAN_BUDGET.offsets; index++) {
      const offset = span * ((index + .5) / LINEAR_SCAN_BUDGET.offsets - .5);
      const cx = (image.width - 1) / 2 + nx * offset, cy = (image.height - 1) / 2 + ny * offset;
      let low = -Infinity, high = Infinity;
      for (const [center, direction, size] of [[cx, dx, image.width], [cy, dy, image.height]]) {
        if (Math.abs(direction) < 1e-8) { if (center < 0 || center > size - 1) { high = -Infinity; break; } }
        else { const a = -center / direction, b = (size - 1 - center) / direction; low = Math.max(low, Math.min(a, b)); high = Math.min(high, Math.max(a, b)); }
      }
      const length = Math.floor(high - low) + 1;
      if (length < 60 || !Number.isFinite(length)) continue;
      if (++rows > LINEAR_SCAN_BUDGET.rows || samples + length > LINEAR_SCAN_BUDGET.samples) return;
      samples += length;
      const luminance = new Uint8Array(length), histogram = new Uint32Array(256);
      let sum = 0;
      for (let i = 0; i < length; i++) {
        const x = Math.max(0, Math.min(image.width - 1, Math.round(cx + (low + i) * dx)));
        const y = Math.max(0, Math.min(image.height - 1, Math.round(cy + (low + i) * dy)));
        const at = (y * image.width + x) * 4, alpha = image.data[at + 3] / 255;
        const value = Math.round((image.data[at] * .299 + image.data[at + 1] * .587 + image.data[at + 2] * .114) * alpha + 255 * (1 - alpha));
        luminance[i] = value; histogram[value]++; sum += value;
      }
      // Otsu over each scanline preserves one-pixel bars; flat printed/background lines exit early.
      let threshold = 0, weight = 0, partial = 0, variance = 0;
      for (let value = 0; value < 255; value++) {
        weight += histogram[value]; partial += value * histogram[value];
        if (!weight || weight === length) continue;
        const delta = partial / weight - (sum - partial) / (length - weight);
        const score = weight * (length - weight) * delta * delta;
        if (score > variance) { variance = score; threshold = value; }
      }
      if (!variance) continue;
      const bits = new BitArray(length); let transitions = 0, previous = false;
      for (let i = 0; i < length; i++) { const black = luminance[i] <= threshold; if (black) bits.set(i); if (black !== previous) transitions++; previous = black; }
      if (transitions < 30) continue;
      // The JS reader returns one result. Mask its extent to discover side-by-side codes too.
      for (let found = 0; found < 12; found++) {
        let result;
        for (const reverse of [false, true]) {
          if (reverse) bits.reverse();
          try { result = reader.decodeRow(rows, bits, hints); }
          catch { /* A row without a valid symbol is an ordinary decoder miss. */ }
          finally { if (reverse) bits.reverse(); reader.reset(); }
          if (result) {
            const points = result.getResultPoints();
            const xs = points.map(p => reverse ? length - 1 - p.getX() : p.getX());
            if (xs.length < 2) break;
            let left = Math.max(0, Math.floor(Math.min(...xs))), right = Math.min(length - 1, Math.ceil(Math.max(...xs)));
            if (right <= left) break;
            // Result points are often start/stop pattern centres, not outer edges. Leaving stop
            // bars behind makes ITF pick the wrong end. Expand only as far as a true quiet zone.
            let narrow = Infinity, run = 1;
            for (let i = left + 1; i <= right; i++) {
              if (bits.get(i) === bits.get(i - 1)) run++;
              else { narrow = Math.min(narrow, run); run = 1; }
            }
            const quiet = Math.max(6, Math.ceil((Number.isFinite(narrow) ? narrow : 1) * 6));
            for (const direction of [-1, 1]) {
              let at = direction < 0 ? left : right, whites = 0;
              while (at >= 0 && at < length) {
                whites = bits.get(at) ? 0 : whites + 1;
                if (whites >= quiet) break;
                at += direction;
              }
              if (direction < 0) left = Math.max(0, at); else right = Math.min(length - 1, at);
            }
            for (let i = left; i <= right; i++) if (bits.get(i)) bits.flip(i);
            const format = BarcodeFormat[result.getBarcodeFormat()];
            let text = result.getText();
            // This installed CodaBar reader retains A-D start/stop sentinels. They are not payload.
            if (format === "CODABAR") {
              if (!/^[A-D]\d{8,40}[A-D]$/.test(text)) break;
              text = text.slice(1, -1);
            }
            if (format === "ITF" && (!/^\d{8,40}$/.test(text) || text.length % 2)) break;
            const key = format + ":" + text;
            const seen = evidence.get(key) ?? new Set<number>(); seen.add(rows); evidence.set(key, seen);
            // No mandatory checksum in these formats: demand agreement on separate physical lines.
            if (!["ITF", "CODABAR", "CODE_39"].includes(format) || seen.size >= 2) record(text, format);
            break;
          }
        }
        if (!result) break;
      }
    }
  }
}
