import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useChallenge } from './useChallenge';
import GuideActions from './GuideActions';
import { challengeLoginHref, challengeSignupHref, rememberChallengeIntent } from '../../utils/barcode-challenge/intent';
import { CAMPAIGN } from '../../utils/barcode-challenge/campaign.mjs';

import { track } from '../../utils/analytics.mjs';

function beginSignup() {
  rememberChallengeIntent();
  track('barcode_signup_click');
}

const JOIN_LABEL = 'Join the free challenge & download your guide';

// The primary call to action for every state: guest, signed-in member who
// has not joined, participant, and someone who withdrew.
export function JoinButton({ className = 'ut-btn ut-btn--primary bc-btn-amber', label = JOIN_LABEL }) {
  const { user, data, loading, act } = useChallenge();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const enrolled = data?.enrolled && data.participant?.status !== 'withdrawn';

  if (enrolled) return <a className={className} href="#join">✓ You’re registered — download your guide</a>;
  if (!user) {
    return <Link className={className} href={challengeSignupHref} onClick={beginSignup}>{label}</Link>;
  }
  const join = async () => {
    track('barcode_signup_click');
    setBusy(true);
    try {
      await act('enrol');
      router.replace('/barcode-challenge#join', undefined, { shallow: true, scroll: false });
      document.getElementById('join')?.scrollIntoView({ behavior: 'smooth' });
    } catch {
      document.getElementById('join')?.scrollIntoView({ behavior: 'smooth' });
    } finally {
      setBusy(false);
    }
  };
  return <button className={className} type="button" onClick={join} disabled={busy || loading}>{busy ? 'Joining…' : label}</button>;
}

export default function JoinPanel() {
  const { user, data, loading, error, act, authLoading } = useChallenge();
  const router = useRouter();
  const [status, setStatus] = useState({ busy: false, error: '' });
  const intent = router.query.join === '1';

  useEffect(() => {
    if (intent && !authLoading) document.getElementById('join')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [intent, authLoading]);

  const join = async () => {
    track('barcode_signup_click');
    setStatus({ busy: true, error: '' });
    try {
      await act('enrol');
      setStatus({ busy: false, error: '' });
    } catch (joinError) {
      setStatus({ busy: false, error: joinError.message });
    }
  };

  if (authLoading || (user && loading)) return <div className="bc-join-card" aria-busy="true"><p role="status">Checking your membership…</p></div>;

  if (!user) {
    return (
      <div className="bc-join-card">
        <h3>Join for free to download the full guide</h3>
        <p>Registration takes a minute. After confirming your email you come straight back here to join the challenge and download your printable guide.</p>
        <ol className="bc-join-steps">
          <li>Create your free Unboxed Together account (or sign in).</li>
          <li>Confirm your email — the link brings you back here.</li>
          <li>Join the challenge and download your guide.</li>
          <li>Start with everyone on {CAMPAIGN.launchLabel}, or pick your own date in My Barcode.</li>
        </ol>
        <div className="button-row">
          <Link className="ut-btn ut-btn--primary bc-btn-amber" href={challengeSignupHref} onClick={beginSignup}>{JOIN_LABEL}</Link>
          <Link className="ut-btn ut-btn--secondary" href={challengeLoginHref} onClick={rememberChallengeIntent}>Already a member? Sign in</Link>
        </div>
        <p className="bc-small">No purchase, health questionnaire or marketing consent is needed to download the guide.</p>
      </div>
    );
  }

  if (error) return <div className="bc-join-card"><p className="onboarding-error" role="alert">{error}</p></div>;

  const enrolled = data?.enrolled && data.participant?.status !== 'withdrawn';
  if (!enrolled) {
    const withdrawn = data?.participant?.status === 'withdrawn';
    return (
      <div className={`bc-join-card ${intent ? 'is-highlight' : ''}`}>
        <h3>{withdrawn ? 'Welcome back — rejoin the challenge?' : intent ? 'One last step: confirm you want to join' : 'You are signed in. Ready to join?'}</h3>
        <p>Joining is free. It adds My Barcode to your member area and unlocks the printable guide. We start together on {CAMPAIGN.launchLabel}; you can choose a different start date afterwards, and withdraw at any time.</p>
        {status.error && <p className="onboarding-error" role="alert">{status.error}</p>}
        <button className="ut-btn ut-btn--primary bc-btn-amber" type="button" onClick={join} disabled={status.busy}>{status.busy ? 'Joining…' : withdrawn ? 'Rejoin the free challenge' : 'Yes, join the free challenge'}</button>
      </div>
    );
  }

  const { summary } = data;
  return (
    <div className="bc-join-card is-joined">
      <p className="bc-kicker">✓ You’re registered</p>
      <h3>Your guide is ready</h3>
      <p>Status: <strong>{summary.statusLabel}</strong>{summary.status === 'active' ? ` · Day ${summary.day} of 30` : ''}</p>
      <GuideActions />
      <div className="button-row">
        <Link className="ut-btn ut-btn--secondary" href="/members/barcode-challenge">{summary.startDate ? 'Open My Barcode' : 'Confirm your start date'} →</Link>
      </div>
    </div>
  );
}
