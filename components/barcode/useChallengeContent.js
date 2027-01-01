import { useEffect, useState } from 'react';
import { identity } from '../../utils/identity-bridge';
import { useAuth } from '../auth/auth-context';

// One section of the challenge for the signed-in participant. Resolves to
// { status: 'loading' | 'ready' | 'refused' | 'error' }. Nothing is stored in
// the browser, and a result is only shown to the account it was sent to.
export function useChallengeContent(section) {
  const { user, loading } = useAuth();
  const key = user ? `${user.id}:${section}` : '';
  const [state, setState] = useState({ key: null });

  useEffect(() => {
    if (loading || !key) return undefined;
    const controller = new AbortController();
    const load = () => fetch(`/api/barcode-challenge/content?section=${encodeURIComponent(section)}`, { signal: controller.signal });
    (async () => {
      let response = await load();
      // An expired session cookie is renewed once and the request retried.
      if (response.status === 401 && await identity.refreshSession().catch(() => null)) response = await load();
      const data = await response.json().catch(() => ({}));
      if (response.ok) return { status: 'ready', data };
      return data.need ? { status: 'refused', need: data.need } : { status: 'error', error: data.error || 'This page could not be loaded. Please try again.' };
    })().then((result) => setState({ key, ...result })).catch((error) => {
      if (error.name !== 'AbortError') setState({ key, status: 'error', error: 'This page could not be loaded. Please check your connection and try again.' });
    });
    return () => controller.abort();
  }, [key, loading, section]);

  if (loading) return { status: 'loading' };
  if (!key) return { status: 'refused', need: 'sign_in' };
  return state.key === key ? state : { status: 'loading' };
}
