import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { identity } from '../identity-bridge';

// Browser side of The Knowledge Challenge. It asks the server for one thing
// at a time and remembers only which view was open and the level number shown
// in the menu. Answers, scores and names are never kept in the browser.

export const knowledgePreview = process.env.NEXT_PUBLIC_KNOWLEDGE_PREVIEW === '1';
const LEVEL_KEY = 'ut-kc-level';
const VIEW_KEY = 'ut-kc-view';

const safely = (work, fallback) => { try { return work(); } catch { return fallback; } };
const announce = () => window.dispatchEvent(new Event('ut-kc-store'));
const subscribe = (listener) => {
  window.addEventListener('ut-kc-store', listener);
  window.addEventListener('storage', listener);
  return () => { window.removeEventListener('ut-kc-store', listener); window.removeEventListener('storage', listener); };
};

// Kept only once something has been played, so a first visit has no level.
export function rememberLevel(level, started = true) {
  safely(() => (started ? window.localStorage.setItem(LEVEL_KEY, String(level)) : window.localStorage.removeItem(LEVEL_KEY)));
  announce();
}
// The level shown in the menu, or null before anything has been played.
export function useLevel() {
  const value = Number(useSyncExternalStore(subscribe, () => safely(() => window.localStorage.getItem(LEVEL_KEY), null), () => null));
  return value >= 1 && value <= 10 ? value : null;
}

// Which question set and view a reviewer last chose. It only says what to ask
// for: the server decides whether this person may have it.
export function chooseView(next) {
  safely(() => window.sessionStorage.setItem(VIEW_KEY, `${next.bank}:${next.view}`));
  announce();
}
export function useView() {
  const raw = useSyncExternalStore(subscribe, () => safely(() => window.sessionStorage.getItem(VIEW_KEY), null), () => null) || '';
  const [bank, view] = raw.split(':');
  return { bank: ['demo', 'approved', 'draft'].includes(bank) ? bank : 'demo', view: view === 'member' ? 'member' : 'visitor' };
}

// Loads one thing and keeps the last copy on screen while it refreshes.
export function useKnowledge(action, params) {
  const key = action ? `${action}?${new URLSearchParams(params || {})}` : null;
  const [tick, setTick] = useState(0);
  const [state, setState] = useState({ key: null, data: null, error: null });
  useEffect(() => {
    if (!key) return undefined;
    let open = true;
    const [name, search] = key.split('?');
    kcGet(name, Object.fromEntries(new URLSearchParams(search))).then((data) => { if (open) setState({ key, data, error: null }); }, (error) => { if (open) setState({ key, data: null, error }); });
    return () => { open = false; };
  }, [key, tick]);
  const reload = useCallback(() => setTick((value) => value + 1), []);
  const current = state.key === key ? state : { data: null, error: null };
  return { data: current.data, error: current.error, loading: Boolean(key) && state.key !== key, reload };
}

export const newRequestId = () => (window.crypto.randomUUID ? window.crypto.randomUUID()
  : '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, (c) => (c ^ (window.crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16)));

async function send(action, options, params) {
  const url = `/api/knowledge-challenge/${action}${params ? `?${new URLSearchParams(params)}` : ''}`;
  const run = () => fetch(url, { ...options, signal: AbortSignal.timeout ? AbortSignal.timeout(20000) : undefined });
  let response;
  try {
    response = await run();
    if (response.status === 401 && await identity.refreshSession?.().catch(() => null)) response = await run();
  } catch {
    throw Object.assign(new Error('We could not reach the challenge. Check your connection and try again.'), { code: 'offline' });
  }
  return response;
}
async function read(response) {
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  const message = data.error || (response.status === 429 ? 'That was a lot of taps. Wait a moment, then try again.' : 'Something went wrong. Your progress is safe. Please try again.');
  throw Object.assign(new Error(message), { code: data.code, status: response.status });
}
export const kcGet = async (action, params = {}) => read(await send(action, {}, params));
export const kcPost = async (action, body) => read(await send(action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }));
export async function kcFile(action, params) {
  const response = await send(action, {}, params);
  if (!response.ok) return read(response);
  return response.blob();
}

export function saveBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
