import { useRef, useState, useEffect, useCallback, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "wouter";
import { clampFloatingLinePosition, floatingLinePosition } from "@/lib/floatingLinePosition";
import { floatingLinePositionStore } from '@/lib/floatingLinePositionStore';
import { findLineModalHost, lineModalFixedOrigin } from '@/lib/floatingLineModalHost';
import { subscribeWebSession } from '@/lib/v402W0/session';
import { Button } from '@/components/ui/button';
import { isAdminPresentation } from "@/lib/adminWebShell";

const LINE_OFFICIAL_URL = "https://lin.ee/Z7Tv87f";

/**
 * LineFloatingButton
 * A draggable floating button that links to the LINE official account.
 * - Positioned at bottom-right by default
 * - Draggable anywhere on screen
 * - Uses the official LINE account URL consistently across web and native apps
 */
export default function LineFloatingButton() {
  const lineUrl = LINE_OFFICIAL_URL;
  const [location] = useLocation();
  const isQuotePage = location.split("?")[0] === "/quote";
  const isManagement = isAdminPresentation(location, typeof navigator === "undefined" ? "" : navigator.userAgent);

  const device = useSyncExternalStore(floatingLinePositionStore.subscribe, floatingLinePositionStore.getSnapshot, floatingLinePositionStore.getSnapshot);
  const pointRef = useRef<{ x: number; y: number } | null>(null);
  const btnRef = useRef<HTMLAnchorElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);
  const pointerId = useRef<number | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [mount, setMount] = useState<{ host: HTMLElement; x: number; y: number } | null>(null);
  const hostRef = useRef<HTMLElement | null>(null);
  const startOffset = useRef({ x: 0, y: 0 });
  const moved = useRef(false);

  const clamp = useCallback((x: number, y: number) => {
    return clampFloatingLinePosition(x, y, window.innerWidth, window.innerHeight, isQuotePage);
  }, [isQuotePage]);

  const cancelDrag = useCallback(() => {
    const id = pointerId.current;
    dragging.current = false; pointerId.current = null; moved.current = true;
    if (id !== null && btnRef.current?.hasPointerCapture(id)) btnRef.current.releasePointerCapture(id);
    setDragActive(false);
  }, []);

  const reposition = useCallback(() => {
    if (dragging.current) return;
    const bounds = floatingLinePosition(window.innerWidth, window.innerHeight, isQuotePage);
    const snapshot = floatingLinePositionStore.getSnapshot(), saved = snapshot.dock;
    const next = snapshot.hasStoredDock ? clamp((saved.xRatio ?? (saved.edge === 'left' ? 0 : 1)) * bounds.maxX, saved.ratio * bounds.maxY) : { x: bounds.initialX, y: bounds.initialY };
    pointRef.current = next; setPos(next);
  }, [clamp, isQuotePage]);

  useEffect(() => {
    void floatingLinePositionStore.hydrate();
    reposition();
  }, [reposition, device.dock, device.hasStoredDock]);

  useEffect(() => {
    cancelDrag(); reposition();
    if (isManagement) { hostRef.current = null; setMount(null); return; }
    let frame: number | null = null;
    let disposed = false;
    const hasHostMotion = (host: HTMLElement) => {
      for (let node: HTMLElement | null = host; node; node = node.parentElement) {
        if (node.getAnimations?.().some(animation => animation.pending || animation.playState === 'running')) return true;
      }
      return false;
    };
    const nextFrame = () => {
      if (!disposed && frame === null) frame = window.requestAnimationFrame(() => { frame = null; detect(); });
    };
    const detect = () => {
      if (disposed) return;
      const host = findLineModalHost(document) ?? document.body;
      if (hostRef.current !== host) { cancelDrag(); hostRef.current = host; }
      const origin = lineModalFixedOrigin(host);
      setMount(previous => previous?.host === host && previous.x === origin.x && previous.y === origin.y ? previous : { host, ...origin });
      // CSS motion changes computed geometry without mutating style/class attributes.
      // Follow only the active host/ancestors, then stop after its final frame.
      if (hasHostMotion(host)) nextFrame();
    };
    const motionEvents = ['animationstart', 'animationend', 'animationcancel', 'transitionrun', 'transitionend', 'transitioncancel'] as const;
    const onMotion = (event: Event) => {
      const target = event.target;
      if (!(target instanceof HTMLElement) || (!target.contains(hostRef.current) && !target.matches('dialog, [role="dialog"], [role="alertdialog"], [data-slot="sheet-content"], [data-slot="drawer-content"]'))) return;
      detect(); nextFrame(); // End/cancel may remove the containing block on the next style update.
    };
    const reflow = () => { cancelDrag(); reposition(); detect(); };
    detect();
    const observer = new MutationObserver(detect);
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open', 'role', 'data-state', 'data-slot', 'aria-hidden', 'hidden', 'inert', 'style', 'class'] });
    motionEvents.forEach(name => document.addEventListener(name, onMotion, true));
    window.addEventListener('resize', reflow);
    window.addEventListener('orientationchange', reflow);
    const unsubscribe = subscribeWebSession(reflow);
    return () => { disposed = true; observer.disconnect(); if (frame !== null) window.cancelAnimationFrame(frame); motionEvents.forEach(name => document.removeEventListener(name, onMotion, true)); window.removeEventListener('resize', reflow); window.removeEventListener('orientationchange', reflow); unsubscribe(); cancelDrag(); };
  }, [cancelDrag, reposition, location, isManagement]);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (!btnRef.current || !pos || dragging.current || e.button !== 0) return;
    dragging.current = true;
    pointerId.current = e.pointerId;
    setDragActive(true);
    moved.current = false;
    startOffset.current = {
      x: e.clientX - pos.x,
      y: e.clientY - pos.y,
    };
    btnRef.current.setPointerCapture(e.pointerId);
    e.preventDefault();
  }, [pos]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging.current || pointerId.current !== e.pointerId) return;
    moved.current = true;
    const newX = e.clientX - startOffset.current.x;
    const newY = e.clientY - startOffset.current.y;
    const next = clamp(newX, newY); pointRef.current = next; setPos(next);
    e.preventDefault();
  }, [clamp]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    if (!dragging.current || pointerId.current !== e.pointerId) return;
    dragging.current = false; pointerId.current = null; setDragActive(false);
    if (btnRef.current?.hasPointerCapture(e.pointerId)) btnRef.current.releasePointerCapture(e.pointerId);
    const current = pointRef.current;
    if (moved.current && current) {
      const bounds = floatingLinePosition(window.innerWidth, window.innerHeight, isQuotePage);
      floatingLinePositionStore.setDock({ edge: current.x < bounds.maxX / 2 ? 'left' : 'right', ratio: bounds.maxY ? current.y / bounds.maxY : 0, xRatio: bounds.maxX ? current.x / bounds.maxX : 0, hidden: false });
    }
    // Exactly one native anchor activation; keyboard and modifier behavior remain intact.
    reposition();
  }, [isQuotePage, reposition]);

  if (!pos || !mount || isManagement) return null;

  const setCollapsed = (hidden: boolean) => {
    const bounds = floatingLinePosition(window.innerWidth, window.innerHeight, isQuotePage);
    floatingLinePositionStore.setDock({ edge: pos.x < bounds.maxX / 2 ? 'left' : 'right', ratio: bounds.maxY ? pos.y / bounds.maxY : 0, xRatio: bounds.maxX ? pos.x / bounds.maxX : 0, hidden });
  };
  if (device.dock.hidden && !dragActive) return createPortal(<Button variant="outline" aria-label="展開 LINE 浮鈕" onClick={() => setCollapsed(false)} style={{ position: 'fixed', left: pos.x - mount.x, top: pos.y - mount.y, zIndex: 9999, minWidth: 44, minHeight: 44 }}>LINE</Button>, mount.host);
  return createPortal(
    <>
    <Button variant="outline" aria-label="收合 LINE 浮鈕" onClick={() => setCollapsed(true)} style={{ position: 'fixed', left: pos.x - mount.x, top: Math.max(0, pos.y - 44) - mount.y, zIndex: 9999, minWidth: 44, minHeight: 44 }}>收合</Button>
    <a
      ref={btnRef}
      href={lineUrl}
      target="_blank"
      rel="noopener noreferrer"
      title="聯絡 LINE 官方帳號"
      aria-label="LINE 官方帳號"
      onClick={(e) => {
        // Prevent default click if dragged
        if (moved.current && e.detail !== 0) e.preventDefault();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={cancelDrag}
      style={{
        position: "fixed",
        left: pos.x - mount.x,
        top: pos.y - mount.y,
        zIndex: 9999,
        touchAction: "none",
        cursor: dragging.current ? "grabbing" : "grab",
        userSelect: "none",
        WebkitUserSelect: "none",
      }}
      className="w-16 h-16 rounded-full shadow-xl flex items-center justify-center transition-shadow hover:shadow-2xl active:shadow-lg"
    >
      {/* LINE logo SVG */}
      <svg
        viewBox="0 0 48 48"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-16 h-16"
        aria-hidden="true"
      >
        <circle cx="24" cy="24" r="24" fill="#06C755" />
        <path
          d="M39.5 22.3C39.5 15.3 32.6 9.6 24 9.6S8.5 15.3 8.5 22.3c0 6.3 5.6 11.6 13.1 12.6.5.1 1.2.3 1.4.8.2.4.1 1.1 0 1.5l-.2 1.4c-.1.4-.4 1.6 1.4.9s9.6-5.7 13.1-9.7c2.4-2.7 3.2-5.3 3.2-7.5z"
          fill="white"
        />
        <path
          d="M20.7 19.2h-1.1c-.2 0-.4.2-.4.4v6.8c0 .2.2.4.4.4h1.1c.2 0 .4-.2.4-.4v-6.8c0-.2-.2-.4-.4-.4zM28.8 19.2h-1.1c-.2 0-.4.2-.4.4v4l-3.1-4.2c0-.1-.1-.1-.1-.1h-1.2c-.2 0-.4.2-.4.4v6.8c0 .2.2.4.4.4h1.1c.2 0 .4-.2.4-.4v-4l3.1 4.2.1.1h1.2c.2 0 .4-.2.4-.4v-6.8c0-.2-.2-.4-.4-.4zM17.8 25h-3v-5.4c0-.2-.2-.4-.4-.4h-1.1c-.2 0-.4.2-.4.4v6.8c0 .1 0 .2.1.3.1.1.2.1.3.1h4.5c.2 0 .4-.2.4-.4v-1.1c0-.2-.2-.3-.4-.3zM35.2 20.6c.2 0 .4-.2.4-.4v-1.1c0-.2-.2-.4-.4-.4h-4.5c-.1 0-.2 0-.3.1-.1.1-.1.2-.1.3v6.8c0 .1 0 .2.1.3.1.1.2.1.3.1h4.5c.2 0 .4-.2.4-.4v-1.1c0-.2-.2-.4-.4-.4h-3v-1.2h3c.2 0 .4-.2.4-.4v-1.1c0-.2-.2-.4-.4-.4h-3v-1.2h3z"
          fill="#06C755"
        />
      </svg>
    </a>
    </>, mount.host
  );
}
