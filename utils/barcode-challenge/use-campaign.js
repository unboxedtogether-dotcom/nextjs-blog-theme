import { useSyncExternalStore } from 'react';
import { ukToday } from './schedule.mjs';

const noop = () => () => {};

// Today's UK date in the browser, or null while server rendering, so the
// countdown is never a stale number baked in at build time and the first
// render always matches the server.
export function useClientToday() {
  return useSyncExternalStore(noop, () => ukToday(), () => null);
}

// A Date for the campaign helpers, taken at midday so the UK date is exact.
export const dateFor = (today) => new Date(`${today}T12:00:00Z`);

// Remembers in this browser tab that the visitor hid a message.
const listeners = new Set();
const subscribe = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };
const read = (key) => { try { return sessionStorage.getItem(key) === 'closed'; } catch { return false; } };
export function useSessionFlag(key) {
  const closed = useSyncExternalStore(subscribe, () => read(key), () => false);
  const close = () => {
    try { sessionStorage.setItem(key, 'closed'); } catch { /* storage blocked */ }
    listeners.forEach((listener) => listener());
  };
  return [closed, close];
}
