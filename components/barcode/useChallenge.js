import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { identity } from '../../utils/identity-bridge';
import { useAuth } from '../auth/auth-context';
import { clearChallengeIntent } from '../../utils/barcode-challenge/intent';

import { track } from '../../utils/analytics.mjs';

const milestoneEvents = {
  registered: 'barcode_registration_complete',
  started: 'barcode_challenge_started',
  completed: 'barcode_challenge_completed',
};

const ChallengeContext = createContext(null);

async function call(method, body) {
  const options = method === 'GET' ? {} : { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
  let response = await fetch('/api/barcode-challenge', options);
  if (response.status === 401 && await identity.refreshSession().catch(() => null)) response = await fetch('/api/barcode-challenge', options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'Something went wrong. Please try again.'), { status: response.status });
  return data;
}

// One shared copy of the signed-in member's challenge record for a page.
export function ChallengeProvider({ children }) {
  const { user, loading: authLoading, updateMember } = useAuth();
  const userId = user?.id;
  // `forUser` records whose data is held, so a guest or a changed account
  // never sees a previous member's record and no effect sets state directly.
  const [state, setState] = useState({ forUser: null, data: null, error: '' });

  useEffect(() => {
    if (authLoading || !userId) return undefined;
    let cancelled = false;
    call('GET').then((data) => { if (!cancelled) setState({ forUser: userId, data, error: '' }); })
      .catch((error) => { if (!cancelled) setState({ forUser: userId, data: null, error: error.message }); });
    return () => { cancelled = true; };
  }, [authLoading, userId]);

  const act = useCallback(async (action, body = {}) => {
    const result = await call('POST', { action, ...body });
    track(milestoneEvents[result.milestone]);
    setState({ forUser: userId, data: result.state, error: '' });
    if (action === 'enrol') clearChallengeIntent();
    // Keeps the site-wide registration status (banner, menus) in step.
    const participant = result.state?.enrolled ? result.state.participant : null;
    updateMember({ challenge: participant && participant.status !== 'withdrawn' ? { status: participant.status, startDate: participant.startDate || null } : null });
    return result.state;
  }, [userId, updateMember]);

  const current = userId && state.forUser === userId;
  const value = {
    loading: authLoading || Boolean(userId && !current),
    data: current ? state.data : null,
    error: current ? state.error : '',
    user,
    authLoading,
    act,
  };
  return <ChallengeContext.Provider value={value}>{children}</ChallengeContext.Provider>;
}

export const useChallenge = () => useContext(ChallengeContext);
