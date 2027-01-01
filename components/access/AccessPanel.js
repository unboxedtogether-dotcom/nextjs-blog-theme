import Link from 'next/link';
import { joinHref } from '../../utils/membership-prompt';
import { rememberChallengeIntent } from '../../utils/barcode-challenge/intent';
import { challengeCta } from '../../utils/barcode-challenge/cta.mjs';

const copy = {
  member: {
    title: 'Unlock more with Unboxed Together',
    body: 'Create your free account to access additional educational resources, practical tools and information designed to help you make more informed everyday choices.',
  },
  challenge: {
    title: 'Ready to take part?',
    body: 'Join the free 30-Day Barcode Challenge to unlock your complete challenge experience.',
  },
};

// Shown in place of content the server declined to send. `need` is the
// server's reason: sign_in, verify_email, join or rejoin.
export default function AccessPanel({ kind = 'member', need = 'sign_in', path = '/members' }) {
  const { title, body } = copy[kind];
  const challenge = kind === 'challenge';
  const cta = challengeCta({ signedIn: need !== 'sign_in', status: need === 'rejoin' ? 'withdrawn' : null });
  return (
    <section className="access-panel" aria-labelledby="access-panel-title">
      <p className="access-panel__eyebrow">{challenge ? 'The 30-Day Barcode Challenge' : 'Free membership'}</p>
      <h2 id="access-panel-title">{title}</h2>
      <p>{need === 'rejoin' ? 'You have withdrawn from the challenge, so its resources are paused. Your earlier record is kept. Rejoin whenever you like to open everything again.' : body}</p>
      {need === 'verify_email' && <p role="note">Please confirm your email address first. Open the link in the email we sent you, or ask for a new one.</p>}
      <div className="button-row">
        {need === 'verify_email' ? <Link className="ut-btn ut-btn--primary bc-btn-amber" href="/resend-verification">Send a new verification link</Link>
          : challenge ? <Link className="ut-btn ut-btn--primary bc-btn-amber" href={cta.href} onClick={need === 'sign_in' ? rememberChallengeIntent : undefined}>{cta.label}</Link>
            : <Link className="ut-btn ut-btn--primary bc-btn-amber" href={joinHref(path)}>Create your free account</Link>}
        {need === 'sign_in' && <Link className="ut-btn ut-btn--secondary" href={`/login?next=${encodeURIComponent(path)}`}>Sign in</Link>}
        {challenge && need !== 'sign_in' && <Link className="ut-btn ut-btn--secondary" href="/barcode-challenge">About the challenge</Link>}
      </div>
    </section>
  );
}
