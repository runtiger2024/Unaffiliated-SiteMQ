// Presentation-only boundary for html2canvas 1.4.x; never apply to the live document.
const modernColor = /^(?:oklch|oklab|lch|lab|color|color-mix|hwb|light-dark)$/i;
const rendererProperties = [
  "color", "background-color", "border-top-color", "border-right-color",
  "border-bottom-color", "border-left-color", "outline-color",
  "text-decoration-color", "-webkit-text-stroke-color", "box-shadow",
  "text-shadow", "background-image", "list-style-image",
] as const;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const channel = (value: string, percentScale: number) => value === "none" ? 0
  : value.endsWith("%") ? Number(value.slice(0, -1)) * percentScale / 100 : Number(value);
const rgba = (rgb: number[], alpha: number) =>
  `rgba(${rgb.map(value => Math.round(clamp(value) * 255)).join(", ")}, ${Number(clamp(alpha).toFixed(5))})`;

// Computed OKLab/OKLCH channels are absolute. Convert via linear sRGB, then clip
// out-of-gamut channels only at this export boundary (theme tokens stay intact).
function oklabToSrgb(name: string, value: string): string | null {
  if (!/^okl(?:ab|ch)$/i.test(name)) return null;
  const [components, opacity = "1"] = value.trim().split(/\s*\/\s*/);
  const parts = components.trim().split(/\s+/);
  if (parts.length !== 3) return null;
  const lightness = channel(parts[0], 1), alpha = channel(opacity, 1);
  let a = channel(parts[1], 0.4), b: number;
  if (name.toLowerCase() === "oklch") {
    const hue = parts[2].match(/^([+-]?(?:\d*\.)?\d+(?:e[+-]?\d+)?)(deg|grad|rad|turn)?$/i);
    if (!hue && parts[2] !== "none") return null;
    const angle = hue ? Number(hue[1]) * ({ deg: Math.PI / 180, grad: Math.PI / 200, rad: 1, turn: Math.PI * 2 }[hue[2]?.toLowerCase() ?? "deg"] ?? NaN) : 0;
    b = a * Math.sin(angle); a *= Math.cos(angle);
  } else b = channel(parts[2], 0.4);
  if (![lightness, a, b, alpha].every(Number.isFinite)) return null;
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const encode = (linear: number) => linear <= 0.0031308 ? 12.92 * linear : 1.055 * linear ** (1 / 2.4) - 0.055;
  return rgba([
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ].map(encode), alpha);
}

// Balanced functions, not a flat regexp: color-mix can nest colors, and gradient
// stops/shadows can contain several functions. Never rewrite URL payloads.
export function pdfCanvasSrgb(value: string, resolveNative?: (color: string) => string): string {
  const functions = /([a-z][\w-]*)\(/gi;
  let result = "", cursor = 0, match: RegExpExecArray | null;
  while ((match = functions.exec(value))) {
    let end = functions.lastIndex, depth = 1, quote = "";
    for (; end < value.length && depth; end++) {
      const char = value[end];
      if (char === "\\") { end++; continue; }
      if (quote) { if (char === quote) quote = ""; continue; }
      if (char === '"' || char === "'") quote = char;
      else if (char === "(") depth++;
      else if (char === ")") depth--;
    }
    if (depth) throw new Error("Unbalanced PDF color function");
    const name = match[1], inner = value.slice(functions.lastIndex, end - 1);
    const original = value.slice(match.index, end);
    let replacement = original;
    if (modernColor.test(name)) {
      const converted = oklabToSrgb(name, inner) ?? resolveNative?.(original);
      if (!converted || /\b(?:oklch|oklab|lch|lab|color|color-mix|hwb|light-dark)\(/i.test(converted)) {
        throw new Error("Unable to convert PDF color to sRGB");
      }
      replacement = converted;
    } else if (name.toLowerCase() !== "url") {
      let content = pdfCanvasSrgb(inner, resolveNative);
      if (/^(?:repeating-)?(?:linear|radial|conic)-gradient$/i.test(name)) {
        // html2canvas also predates explicit gradient interpolation spaces.
        content = content.replace(/^\s*in\s+[\w-]+(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?\s*,\s*/i, "")
          .replace(/\s+in\s+[\w-]+(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?(?=\s*,)/i, "");
      }
      replacement = `${name}(${content})`;
    }
    result += value.slice(cursor, match.index) + replacement;
    cursor = end; functions.lastIndex = end;
  }
  return result + value.slice(cursor);
}

export function preparePdfCanvasClone(clonedDocument: Document, clonedRoot: HTMLElement): void {
  if ((typeof document !== "undefined" && clonedDocument === document) || clonedRoot.ownerDocument !== clonedDocument) {
    throw new Error("PDF color compatibility requires the cloned document");
  }
  const view = clonedDocument.defaultView;
  if (!view) throw new Error("PDF clone has no window");
  let context: CanvasRenderingContext2D | null | undefined;
  const resolveNative = (color: string) => {
    // The browser resolves other computed modern colors (Lab/P3/color-mix), but
    // readback is explicitly sRGB. The scratch canvas is never attached to DOM.
    context ??= clonedDocument.createElement("canvas").getContext("2d", { colorSpace: "srgb", willReadFrequently: true });
    if (!context) throw new Error("PDF sRGB canvas unavailable");
    context.fillStyle = "#010203"; context.fillStyle = color; const first = context.fillStyle;
    context.fillStyle = "#040506"; context.fillStyle = color;
    if (first !== context.fillStyle) throw new Error("Browser cannot resolve PDF color");
    context.clearRect(0, 0, 1, 1); context.fillRect(0, 0, 1, 1);
    const data = context.getImageData(0, 0, 1, 1).data;
    return rgba([data[0] / 255, data[1] / 255, data[2] / 255], data[3] / 255);
  };
  const elements = new Set<Element>([clonedDocument.documentElement, clonedDocument.body, clonedRoot, ...Array.from(clonedRoot.querySelectorAll("*"))]);
  const changes: { style: CSSStyleDeclaration; property: string; value: string }[] = [];
  // Snapshot every computed value first: setting an ancestor must not alter the
  // inherited/currentColor values that are about to be exported on descendants.
  for (const element of Array.from(elements)) {
    if (!element || !("style" in element)) continue;
    const style = (element as HTMLElement).style, computed = view.getComputedStyle(element);
    for (const property of rendererProperties) {
      const value = computed.getPropertyValue(property);
      const converted = pdfCanvasSrgb(value, resolveNative);
      if (converted !== value) changes.push({ style, property, value: converted });
    }
  }
  for (const { style, property, value } of changes) style.setProperty(property, value, "important");
}
