import { useLayoutEffect, useRef, useState } from 'react';
import { readStoredAdminSidebar, saveStoredAdminSidebar, type AdminGroupId } from '@/lib/adminSidebarMemory';
export function useAdminSidebarMemory(key: string | null, ready: boolean, iconMode: boolean, mobileOpen: boolean) {
  const contentRef = useRef<HTMLDivElement>(null);
  const memory = useRef(readStoredAdminSidebar(key));
  const [collapsed, setCollapsed] = useState(memory.current.collapsed);
  const restored = useRef(false);
  useLayoutEffect(() => {
    restored.current = false;
    memory.current = readStoredAdminSidebar(key);
    setCollapsed(memory.current.collapsed);
    if (!ready) return;
    const frame = requestAnimationFrame(() => {
      if (contentRef.current) contentRef.current.scrollTop = memory.current.scrollTop;
      restored.current = true;
    });
    return () => { cancelAnimationFrame(frame); restored.current = false; };
  }, [key, ready, iconMode, mobileOpen]);
  const persistScroll = () => {
    if (!restored.current || !contentRef.current) return;
    memory.current = { ...memory.current, scrollTop: contentRef.current.scrollTop };
    saveStoredAdminSidebar(key, memory.current);
  };
  const toggle = (id: AdminGroupId) => {
    persistScroll();
    const next = { ...memory.current.collapsed, [id]: memory.current.collapsed[id] !== true };
    memory.current = { ...memory.current, collapsed: next };
    setCollapsed(next);
    saveStoredAdminSidebar(key, memory.current);
  };
  return { contentRef, collapsed, toggle, persistScroll };
}
