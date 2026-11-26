import React, { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

const gateState = vi.hoisted(() => ({
  loading: false,
  error: false,
  flags: {} as Record<string, unknown> | undefined,
}));

vi.mock("@/lib/trpc", () => ({
  trpc: {
    public: {
      clientFeatures: {
        useQuery: () => ({
          data: gateState.flags,
          isLoading: gateState.loading,
          isError: gateState.error,
        }),
      },
    },
  },
}));
vi.mock("wouter", () => ({ Link: ({ children, ...props }: any) => <a {...props}>{children}</a> }));
vi.mock("@/components/UserDashboardLayout", () => ({
  default: ({ children }: any) => <main data-hidden-layout="true">{children}</main>,
}));

import { MemberFeatureGate } from "../client/src/components/MemberFeatureGate";
import { useAdminSidebarMemory } from "../client/src/hooks/useAdminSidebarMemory";
import {
  adminSidebarKey,
  readAdminSidebarMemory,
  readStoredAdminSidebar,
  saveStoredAdminSidebar,
} from "../client/src/lib/adminSidebarMemory";

// Actual ReactDOM reconciler with a deliberately small inert host. ScrollTop is
// stubbed on the host element; this is synthetic DOM coverage, not native browser
// scrolling or screenshot coverage.
class HostNode extends EventTarget {
  parentNode: HostNode | null = null;
  childNodes: HostNode[] = [];
  ownerDocument!: HostDocument;
  constructor(public nodeType: number, public nodeName: string, public nodeValue: string | null = null) { super(); }
  appendChild(n: HostNode) { n.parentNode?.removeChild(n); this.childNodes.push(n); n.parentNode = this; return n; }
  insertBefore(n: HostNode, b: HostNode | null) { if (!b) return this.appendChild(n); n.parentNode?.removeChild(n); this.childNodes.splice(this.childNodes.indexOf(b), 0, n); n.parentNode = this; return n; }
  removeChild(n: HostNode) { const i = this.childNodes.indexOf(n); if (i >= 0) this.childNodes.splice(i, 1); n.parentNode = null; return n; }
  get firstChild() { return this.childNodes[0] ?? null; }
  get lastChild(): HostNode | null { return this.childNodes.at(-1) ?? null; }
  get nextSibling(): HostNode | null { return this.parentNode?.childNodes[this.parentNode.childNodes.indexOf(this) + 1] ?? null; }
  get textContent(): string { return this.nodeType === 3 ? this.nodeValue ?? "" : this.childNodes.map(n => n.textContent).join(""); }
  set textContent(v: string) { this.childNodes = []; if (v) this.appendChild(this.ownerDocument.createTextNode(v)); }
  contains(n: HostNode): boolean { return n === this || this.childNodes.some(c => c.contains(n)); }
}
class HostElement extends HostNode {
  attributes = new Map<string, string>();
  style = { setProperty() {} };
  value = ""; checked = false; disabled = false; multiple = false; type = "";
  namespaceURI = "http://www.w3.org/1999/xhtml";
  scrollTop = 0;
  constructor(public tagName: string) { super(1, tagName.toUpperCase()); this.tagName = tagName.toUpperCase(); }
  setAttribute(k: string, v: string) { this.attributes.set(k, String(v)); }
  getAttribute(k: string) { return this.attributes.get(k) ?? null; }
  removeAttribute(k: string) { this.attributes.delete(k); }
  focus() {}
  click() {}
}
class HostDocument extends HostNode {
  documentElement: HostElement; body: HostElement; activeElement: HostElement; defaultView: any;
  visibilityState = "visible";
  constructor() { super(9, "#document"); this.ownerDocument = this; this.documentElement = this.createElement("html"); this.body = this.createElement("body"); this.activeElement = this.body; }
  createElement(name: string) { const e = new HostElement(name); e.ownerDocument = this; return e; }
  createElementNS(_ns: string, name: string) { return this.createElement(name); }
  createTextNode(v: string) { const n = new HostNode(3, "#text", v); n.ownerDocument = this; return n; }
}
class Store {
  rows = new Map<string, string>(); fail = false;
  getItem(k: string) { if (this.fail) throw new Error("STORAGE_FAILURE"); return this.rows.get(k) ?? null; }
  setItem(k: string, v: string) { if (this.fail) throw new Error("STORAGE_FAILURE"); this.rows.set(k, v); }
}
function props(e: HostElement): any { const key = Object.keys(e).find(k => k.startsWith("__reactProps$")); return key ? (e as any)[key] : undefined; }
function allNodes(n: HostNode): HostElement[] { return [...(n instanceof HostElement ? [n] : []), ...n.childNodes.flatMap(allNodes)]; }

let store: Store;
let documentHost: HostDocument;
let container: HostElement;
let root: Root;

function MemoryProbe({ accountKey, ready, iconMode, mobileOpen }: { accountKey: string | null; ready: boolean; iconMode: boolean; mobileOpen: boolean }) {
  const memory = useAdminSidebarMemory(accountKey, ready, iconMode, mobileOpen);
  return <div ref={memory.contentRef} data-scroll="true"><button onClick={() => memory.toggle("daily")} data-collapsed={String(memory.collapsed.daily === true)}>toggle</button><button onClick={memory.persistScroll}>save</button></div>;
}
function GateProbe({ feature }: { feature: any }) {
  return <MemberFeatureGate feature={feature}><span data-child="mounted">PRIVATE-DATA</span></MemberFeatureGate>;
}
async function renderMemory(props_: { accountKey: string | null; ready: boolean; iconMode: boolean; mobileOpen: boolean }) {
  await act(async () => root.render(<MemoryProbe {...props_} />));
}
async function remountMemory(props_: { accountKey: string | null; ready: boolean; iconMode: boolean; mobileOpen: boolean }) {
  await act(async () => root.unmount());
  container = documentHost.createElement("div"); root = createRoot(container as any);
  await renderMemory(props_);
}

beforeEach(() => {
  store = new Store();
  documentHost = new HostDocument();
  const win = { document: documentHost, sessionStorage: store, Node: HostNode, Element: HostElement, HTMLElement: HostElement, HTMLIFrameElement: class extends HostElement {}, addEventListener() {}, removeEventListener() {} };
  documentHost.defaultView = win;
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", documentHost);
  vi.stubGlobal("HTMLElement", HostElement);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("sessionStorage", store);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { cb(0); return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => {});
  gateState.loading = false; gateState.error = false; gateState.flags = {};
  container = documentHost.createElement("div"); root = createRoot(container as any);
});
afterEach(async () => { await act(async () => root.unmount()); vi.unstubAllGlobals(); });

describe("admin sidebar memory actual React mount/remount", () => {
  it("persists collapsed groups and synthetic scroll, then restores both on a cold remount", async () => {
    const key = adminSidebarKey(7, "admin")!;
    await renderMemory({ accountKey: key, ready: true, iconMode: false, mobileOpen: false });
    const scroll = allNodes(container).find(e => e.getAttribute("data-scroll") === "true")!;
    scroll.scrollTop = 287;
    const toggle = allNodes(container).find(e => e.tagName === "BUTTON" && e.textContent === "toggle")!;
    await act(async () => props(toggle).onClick());
    expect(readStoredAdminSidebar(key)).toMatchObject({ scrollTop: 287, collapsed: { daily: true } });
    await remountMemory({ accountKey: key, ready: true, iconMode: false, mobileOpen: false });
    const restored = allNodes(container).find(e => e.getAttribute("data-scroll") === "true")!;
    expect(restored.scrollTop).toBe(287);
    expect(allNodes(container).find(e => e.textContent === "toggle")!.getAttribute("data-collapsed")).toBe("true");
  });

  it("isolates actor id and role, and a ready=false remount never clears existing memory", async () => {
    const admin = adminSidebarKey(7, "admin")!;
    const user = adminSidebarKey(7, "user")!;
    expect(admin).not.toBe(user);
    saveStoredAdminSidebar(admin, { version: 1, scrollTop: 99, collapsed: { daily: true } });
    saveStoredAdminSidebar(user, { version: 1, scrollTop: 11, collapsed: { daily: false } });
    await renderMemory({ accountKey: admin, ready: false, iconMode: false, mobileOpen: false });
    expect(readStoredAdminSidebar(admin)).toMatchObject({ scrollTop: 99, collapsed: { daily: true } });
    await remountMemory({ accountKey: admin, ready: true, iconMode: true, mobileOpen: true });
    expect((allNodes(container).find(e => e.getAttribute("data-scroll") === "true")!).scrollTop).toBe(99);
    expect(readStoredAdminSidebar(user).scrollTop).toBe(11);
  });

  it("keeps navigation usable when storage read/write throws and supports null keys", async () => {
    const key = adminSidebarKey(8, "admin")!;
    store.fail = true;
    expect(() => readStoredAdminSidebar(key)).not.toThrow();
    await renderMemory({ accountKey: null, ready: true, iconMode: false, mobileOpen: false });
    const toggle = allNodes(container).find(e => e.textContent === "toggle")!;
    await act(async () => props(toggle).onClick());
    expect(container.textContent).toContain("toggle");
    expect(readAdminSidebarMemory("not-json")).toEqual({ version: 1, scrollTop: 0, collapsed: {} });
  });
});

describe("MemberFeatureGate actual render", () => {
  it("does not mount children while loading, on error, or when the exact switch is false", async () => {
    for (const state of [
      { loading: true, error: false, flags: { agentSubscriptionEnabled: true } },
      { loading: false, error: true, flags: { agentSubscriptionEnabled: true } },
      { loading: false, error: false, flags: { agentSubscriptionEnabled: false } },
    ]) {
      gateState.loading = state.loading; gateState.error = state.error; gateState.flags = state.flags;
      await act(async () => root.render(<GateProbe feature="agentSubscriptionEnabled" />));
      expect(allNodes(container).some(e => e.getAttribute("data-child") === "mounted")).toBe(false);
      expect(container.textContent).not.toContain("PRIVATE-DATA");
    }
  });

  it("mounts children only for exact true, and removes stale member data after invalidation/logout", async () => {
    gateState.flags = { agentSubscriptionEnabled: true };
    await act(async () => root.render(<GateProbe feature="agentSubscriptionEnabled" />));
    expect(container.textContent).toContain("PRIVATE-DATA");
    gateState.flags = { agentSubscriptionEnabled: false };
    await act(async () => root.render(<GateProbe feature="agentSubscriptionEnabled" />));
    expect(container.textContent).not.toContain("PRIVATE-DATA");
    gateState.flags = undefined;
    gateState.error = true;
    await act(async () => root.render(<GateProbe feature="agentSubscriptionEnabled" />));
    expect(container.textContent).not.toContain("PRIVATE-DATA");
  });
});
