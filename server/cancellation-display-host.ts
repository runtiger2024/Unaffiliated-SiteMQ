// Inert DOM host only; real ReactDOM renders product components. No layout emulation.
export class HostNode extends EventTarget {
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(node: HostNode) { node.parentNode?.removeChild(node); this.childNodes.push(node); node.parentNode = this; return node; }
  insertBefore(node: HostNode, before: HostNode | null) { if (!before) return this.appendChild(node); node.parentNode?.removeChild(node); this.childNodes.splice(this.childNodes.indexOf(before), 0, node); node.parentNode = this; return node; }
  removeChild(node: HostNode) { this.childNodes.splice(this.childNodes.indexOf(node), 1); node.parentNode = null; return node; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? (this.nodeValue ?? "") : this.childNodes.map(n => n.textContent).join(""); }
  set textContent(value: string) { this.childNodes = []; if (value) { const n = new HostNode(3, "#text", value); n.ownerDocument = this.ownerDocument; this.appendChild(n); } }
  contains(node: HostNode): boolean { return node === this || this.childNodes.some(n => n.contains(node)); }
}
export class HostElement extends HostNode {
  attributes = new Map<string, string>();
  style = { setProperty() {} }; value = ""; checked = false; disabled = false; multiple = false; type = "";
  namespaceURI = "http://www.w3.org/1999/xhtml";
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(key: string, value: string) { this.attributes.set(key, String(value)); if (key === "disabled") this.disabled = true; }
  getAttribute(key: string) { return this.attributes.get(key) ?? null; }
  removeAttribute(key: string) { this.attributes.delete(key); if (key === "disabled") this.disabled = false; }
  focus() {}
}
export class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: unknown;
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const e = new HostElement(name); e.ownerDocument = this; return e; }
  createElementNS(_namespace: string, name: string) { return this.createElement(name); }
  createTextNode(value: string) { const e = new HostNode(3, "#text", value); e.ownerDocument = this; return e; }
}
