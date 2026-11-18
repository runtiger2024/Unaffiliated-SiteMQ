import { useRef, useState, useEffect, useCallback } from "react";
import { useLocation } from "wouter";
import { clampFloatingLinePosition, floatingLinePosition } from "@/lib/floatingLinePosition";
import { SupportSummary } from "./SupportSummary";
import { supportScreenLabel } from "@/lib/supportSummary";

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

  const btnRef = useRef<HTMLAnchorElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const dragging = useRef(false);
  const startOffset = useRef({ x: 0, y: 0 });
  const moved = useRef(false);

  const clamp = useCallback((x: number, y: number) => {
    return clampFloatingLinePosition(x, y, window.innerWidth, window.innerHeight, isQuotePage);
  }, [isQuotePage]);

  useEffect(() => {
    const reposition = () => {
      const bounds = floatingLinePosition(window.innerWidth, window.innerHeight, isQuotePage);
      setPos(current => current ? clamp(current.x, current.y) : { x: bounds.initialX, y: bounds.initialY });
    };
    reposition();
    window.addEventListener("resize", reposition);
    return () => window.removeEventListener("resize", reposition);
  }, [clamp, isQuotePage]);

  const onPointerDown = useCallback((e: React.PointerEvent) => {
    if (!btnRef.current || !pos) return;
    dragging.current = true;
    moved.current = false;
    startOffset.current = {
      x: e.clientX - pos.x,
      y: e.clientY - pos.y,
    };
    btnRef.current.setPointerCapture(e.pointerId);
    e.preventDefault();
  }, [pos]);

  const onPointerMove = useCallback((e: React.PointerEvent) => {
    if (!dragging.current) return;
    moved.current = true;
    const newX = e.clientX - startOffset.current.x;
    const newY = e.clientY - startOffset.current.y;
    setPos(clamp(newX, newY));
    e.preventDefault();
  }, [clamp]);

  const onPointerUp = useCallback((e: React.PointerEvent) => {
    dragging.current = false;
    if (btnRef.current?.hasPointerCapture(e.pointerId)) btnRef.current.releasePointerCapture(e.pointerId);
    // Exactly one native anchor activation; keyboard and modifier behavior remain intact.
  }, [lineUrl]);

  if (!pos) return null;

  return (
    <>
    <div style={{ position: 'fixed', left: Math.max(8, Math.min(pos.x - 104, window.innerWidth - 152)), top: Math.max(8, pos.y - 52), zIndex: 9998 }}><SupportSummary resetKey={location} screenLabel={supportScreenLabel(location)} triggerClassName="bg-background shadow-lg" /></div>
    <a
      ref={btnRef}
      href={lineUrl}
      target="_blank"
      rel="noopener noreferrer"
      title="聯絡 LINE 官方帳號"
      aria-label="LINE 官方帳號"
      onClick={(e) => {
        // Prevent default click if dragged
        if (moved.current) e.preventDefault();
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => { dragging.current = false; moved.current = true; }}
      style={{
        position: "fixed",
        left: pos.x,
        top: pos.y,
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
    </>
  );
}
