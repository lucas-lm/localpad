import { useCallback, useSyncExternalStore } from 'react';

/**
 * Sidebar visibility, shared by the toggle in the editor's top bar and the panel itself.
 * On wide screens the choice is remembered; on narrow screens the panel is an overlay
 * that always starts closed.
 */

const KEY = 'localpad:sidebar';
const EVENT = 'localpad:sidebar';
const WIDE = '(min-width: 800px)';

export function isWide(): boolean {
  return window.matchMedia(WIDE).matches;
}

let narrowOpen = false;

function read(): boolean {
  if (!isWide()) return narrowOpen;
  try {
    return localStorage.getItem(KEY) !== 'closed';
  } catch {
    return true;
  }
}

function subscribe(onChange: () => void) {
  const mq = window.matchMedia(WIDE);
  window.addEventListener(EVENT, onChange);
  mq.addEventListener('change', onChange);
  return () => {
    window.removeEventListener(EVENT, onChange);
    mq.removeEventListener('change', onChange);
  };
}

export function setSidebarOpen(open: boolean) {
  if (isWide()) {
    try {
      localStorage.setItem(KEY, open ? 'open' : 'closed');
    } catch {
      // Storage unavailable: the choice just isn't remembered.
    }
  } else {
    narrowOpen = open;
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useSidebar() {
  const open = useSyncExternalStore(subscribe, read);
  const toggle = useCallback(() => setSidebarOpen(!read()), []);
  return [open, setSidebarOpen, toggle] as const;
}
