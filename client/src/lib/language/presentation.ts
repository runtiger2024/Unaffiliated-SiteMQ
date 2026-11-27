import { convertDisplayText, type Language } from "./convert";

const DISPLAY_ATTRIBUTES = ["placeholder", "title", "aria-label", "aria-description", "aria-valuetext", "alt"] as const;
const BOUNDARY_ATTRIBUTES = ["translate", "data-language-skip", "data-language", "contenteditable", "class", "value"];
const RAW_BOUNDARY = '[translate="no"], [data-language-skip], [data-language="raw"], .notranslate, .ignore-opencc, [contenteditable]:not([contenteditable="false"])';
const NON_TEXT = "script, style, noscript, template, textarea, input, code, pre, kbd, samp";
interface Original { source: string; shown: string }

/**
 * Document-wide display adapter, including lazy content, Radix portals and toasts.
 * Never wraps/replaces/adds/removes React nodes or writes value/textContent/innerHTML.
 * React continues to own the node identity, props and original application data.
 * Our own writes occur with the observer disconnected, so every observed record
 * is author-originated (including writes whose value equals the previous display).
 */
export function createLanguagePresentation(doc: Document, initial: Language) {
  let language = initial;
  let stopped = false;
  const originalLang = doc.documentElement.getAttribute("lang");
  const texts = new Map<Text, Original>();
  const attrs = new Map<Element, Map<string, Original>>();
  const Observer = doc.defaultView?.MutationObserver;
  if (!Observer) throw new Error("Language presentation requires MutationObserver");

  const isConnected = (node: Node) => node.isConnected && node.ownerDocument === doc;
  const skipElement = (element: Element) => Boolean(element.closest(RAW_BOUNDARY));
  const skipText = (node: Text) => {
    const parent = node.parentElement;
    if (!parent || skipElement(parent) || parent.closest(NON_TEXT)) return true;
    // Native option text is also its canonical form value unless value is explicit.
    const option = parent.closest("option");
    return Boolean(option && !option.hasAttribute("value"));
  };

  function updateText(node: Text) {
    if (!isConnected(node)) { texts.delete(node); return; }
    const state = texts.get(node);
    if (skipText(node)) {
      if (state && node.data === state.shown) node.nodeValue = state.source;
      texts.delete(node);
      return;
    }
    const source = state?.source ?? node.data;
    const shown = convertDisplayText(source, language);
    // Only retain nodes that have ever needed conversion. Non-Han text and numeric
    // values do not grow a per-node cache. Existing records retain exact originals.
    if (shown !== source || state) texts.set(node, { source, shown });
    if (node.data !== shown) node.nodeValue = shown;
  }

  function updateAttribute(element: Element, name: string) {
    if (!isConnected(element)) { attrs.delete(element); return; }
    const states = attrs.get(element);
    const state = states?.get(name);
    const current = element.getAttribute(name);
    if (current === null || skipElement(element) || element.closest("script, style, code, pre, kbd, samp")) {
      if (state && current === state.shown) element.setAttribute(name, state.source);
      states?.delete(name);
      if (states?.size === 0) attrs.delete(element);
      return;
    }
    const source = state?.source ?? current;
    const shown = convertDisplayText(source, language);
    if (shown !== source || state) {
      const next = states ?? new Map<string, Original>();
      next.set(name, { source, shown });
      attrs.set(element, next);
    }
    if (current !== shown) element.setAttribute(name, shown);
  }

  function visit(node: Node) {
    if (node.nodeType === 3) { updateText(node as Text); return; }
    if (node.nodeType === 1) {
      for (const name of DISPLAY_ATTRIBUTES) updateAttribute(node as Element, name);
    }
    for (const child of Array.from(node.childNodes)) visit(child);
  }

  function prune() {
    for (const [node, state] of Array.from(texts)) if (!isConnected(node)) {
      if (node.data === state.shown) node.nodeValue = state.source;
      texts.delete(node);
    }
    for (const [node, states] of Array.from(attrs)) if (!isConnected(node)) {
      for (const [name, state] of Array.from(states)) {
        if (node.getAttribute(name) === state.shown) node.setAttribute(name, state.source);
      }
      attrs.delete(node);
    }
  }

  function processRecords(records: MutationRecord[]) {
    const changed = new Set<Node>();
    let removed = false;
    for (const record of records) {
      if (record.type === "characterData") {
        // All records here are external/React authored, not our own conversion.
        // This also correctly handles a new source equal to the previous shown text.
        texts.delete(record.target as Text);
        changed.add(record.target);
      } else if (record.type === "attributes") {
        const name = record.attributeName!;
        if ((DISPLAY_ATTRIBUTES as readonly string[]).includes(name)) {
          const states = attrs.get(record.target as Element);
          states?.delete(name);
          if (states?.size === 0) attrs.delete(record.target as Element);
        }
        changed.add(record.target);
      } else {
        for (const added of Array.from(record.addedNodes)) changed.add(added);
        if (record.removedNodes.length) removed = true;
      }
    }
    if (removed) prune();
    for (const node of Array.from(changed)) if (isConnected(node)) visit(node);
  }

  function observe() {
    observer.observe(doc.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: [...DISPLAY_ATTRIBUTES, ...BOUNDARY_ATTRIBUTES],
    });
  }

  const observer = new Observer(records => {
    if (stopped) return;
    observer.disconnect();
    try { processRecords(records); } finally { if (!stopped) observe(); }
  });

  function refresh(next: Language) {
    if (stopped) return;
    // Flush pending React writes before using the original cache for a language switch.
    const pending = observer.takeRecords();
    observer.disconnect();
    try {
      processRecords(pending);
      language = next;
      prune();
      visit(doc.documentElement);
      doc.documentElement.lang = next;
    } finally { if (!stopped) observe(); }
  }

  function stop() {
    if (stopped) return;
    const pending = observer.takeRecords();
    observer.disconnect();
    processRecords(pending);
    stopped = true;
    // Restore only still-owned display values; never clobber a newer external write.
    for (const [node, state] of Array.from(texts)) {
      if (isConnected(node) && node.data === state.shown) node.nodeValue = state.source;
    }
    for (const [element, states] of Array.from(attrs)) {
      if (!isConnected(element)) continue;
      for (const [name, state] of Array.from(states)) {
        if (element.getAttribute(name) === state.shown) element.setAttribute(name, state.source);
      }
    }
    texts.clear(); attrs.clear();
    if (originalLang === null) doc.documentElement.removeAttribute("lang");
    else doc.documentElement.setAttribute("lang", originalLang);
  }

  refresh(initial);
  return { setLanguage: refresh, stop };
}
