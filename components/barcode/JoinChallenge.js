import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useChallenge } from './useChallenge';
import GuideActions from './GuideActions';
import { Icon } from './Ui';
import { challengeLoginHref, rememberChallengeIntent } from '../../utils/barcode-challenge/intent';
import { challengeCta, isTakingPart } from '../../utils/barcode-challenge/cta.mjs';
import { AREA_PATH, sectionHref, unlocks } from '../../utils/barcode-challenge/public-content.mjs';
import { CAMPAIGN } from '../../utils/barcode-challenge/campaign.mjs';

import { track } from '../../utils/analytics.mjs';

function beginSignup() {
  rememberChallengeIntent();
  track('barcode_signup_click');
}

// Today's status for the signed-in member, or null.
const statusOf = (data) => (data?.enrolled ? data.summary?.status || data.participant?.status : null) || null;

// The primary button, worded for whoever is looking at it. It never joins
// anyone: members who have not joined are taken to the confirmation panel.
export function JoinButton({ className = 'ut-btn ut-btn--primary bc-btn-amber' }) {
  const { user, data, loading, authLoading } = useChallenge();
  const cta = challengeCta({ signedIn: Boolean(user), status: statusOf(data) });
  const guest = !user;
  // Holds the space until a member's own status is known.
  const waiting = authLoading ? 'bc-cta-wait' : user && loading ? 'is-pending' : '';
  const props = { className: `${className} ${waiting}`, href: cta.href, onClick: guest ? beginSignup : undefined };
  return cta.href.includes('#join') ? <a {...props} href="#join">{cta.label}</a> : <Link {...props}>{cta.label}</Link>;
}

const UnlockList = () => <ul className="bc-ticks">{unlocks.map((item) => <li key={item}><Icon name="check" size={18} />{item}</li>)}</ul>;

// The only place a member joins or rejoins: it says what will happen, then
// waits for a clear click. Used here and in My Barcode.
export function JoinConfirm({ withdrawn = false, highlight = false }) {
  const { act } = useChallenge();
  const [status, setStatus] = useState({ busy: false, error: '' });
  const join = async () => {
    track('barcode_signup_click');
    setStatus({ busy: true, error: '' });
    try {
      await act('enrol');
    } catch (error) {
      setStatus({ busy: false, error: error.message, need: error.need });
    }
  };
  return (
    <div className={`bc-join-card ${highlight ? 'is-highlight' : ''}`}>
      <p className="bc-kicker">{withdrawn ? 'You have withdrawn' : highlight ? 'One last step' : 'You are signed in'}</p>
      <h3>{withdrawn ? 'Rejoin the Challenge' : 'Join the Challenge'}</h3>
      <p>{withdrawn ? 'Your earlier record is kept, so you pick up where you left off. Rejoining opens everything again:' : 'Joining is free and opens all of this straight away, before the start date:'}</p>
      <UnlockList />
      <p>We start together on {CAMPAIGN.launchLabel}. You can choose a different start date afterwards, and withdraw at any time.</p>
      {status.error && <p className="onboarding-error" role="alert">{status.error}{status.need === 'verify_email' && <> <Link href="/resend-verification">Send a new verification link</Link></>}</p>}
      <button className="ut-btn ut-btn--primary bc-btn-amber" type="button" onClick={join} disabled={status.busy}>{status.busy ? 'Joining…' : withdrawn ? 'Yes, rejoin the challenge' : 'Yes, join the challenge — it’s free'}</button>
      <p className="bc-small">You are not joined until you press this button. Joining does not sign you up to marketing emails, a health questionnaire or a paid membership.</p>
      {withdrawn && <p className="bc-small">You can still <Link href={AREA_PATH}>download or delete your saved answers</Link> without rejoining.</p>}
    </div>
  );
}

export default function JoinPanel() {
  const { user, data, loading, error, authLoading } = useChallenge();
  const router = useRouter();
  const intent = router.query.join === '1';

  useEffect(() => {
    if (intent && !authLoading) document.getElementById('join')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [intent, authLoading]);

  if (user && loading) return <div className="bc-join-card" aria-busy="true"><p role="status">Checking your membership…</p></div>;

  if (!user) {
    return (
      <div className="bc-join-card">
        <p className="bc-kicker">Completely free</p>
        <h3>Ready to take part?</h3>
        <p>Create your free account and join the challenge to unlock your complete guide, practical resources, meal ideas, interactive tools and personal progress tracking.</p>
        <UnlockList />
        <div className="button-row">
          <JoinButton />
          <Link className="ut-btn ut-btn--secondary" href={challengeLoginHref} onClick={rememberChallengeIntent}>Already a member? Sign in</Link>
        </div>
        <p className="bc-small">No purchase, health questionnaire or marketing consent is needed.</p>
      </div>
    );
  }

  if (error) return <div className="bc-join-card"><p className="onboarding-error" role="alert">{error}</p></div>;

  const status = statusOf(data);
  if (!isTakingPart(status)) return <JoinConfirm withdrawn={status === 'withdrawn'} highlight={intent} />;

  const { summary } = data;
  return (
    <div className="bc-join-card is-joined">
      <p className="bc-kicker">✓ You’re taking part</p>
      <h3>{status === 'completed' ? 'You completed the challenge' : 'Your challenge is open'}</h3>
      <p>Status: <strong>{summary.statusLabel}</strong>{status === 'active' ? ` · Day ${summary.day} of 30` : ''}</p>
      <div className="button-row">
        <JoinButton />
        <Link className="ut-btn ut-btn--secondary" href={sectionHref('start')}>Read the full instructions</Link>
      </div>
      <GuideActions />
    </div>
  );
}
