import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '../auth/auth-context';
import { isQuietPath } from '../../utils/membership-prompt';
import { CAMPAIGN, campaignPhase, countdownLabel } from '../../utils/barcode-challenge/campaign.mjs';
import { CAMPAIGN_BANNER_KEY as KEY } from '../../utils/first-paint.mjs';
import { rememberChallengeIntent } from '../../utils/barcode-challenge/intent';
import { GUEST_JOIN_LABEL, challengeCta, isTakingPart } from '../../utils/barcode-challenge/cta.mjs';
import { dateFor, useClientToday, useSessionFlag } from '../../utils/barcode-challenge/use-campaign';

// True when the campaign banner should take the banner slot on this page.
// Not shown on the challenge page itself, sign-in/sign-up steps or member
// pages, and never once the shared 30 days are over. `pending` is the static
// HTML, before the browser's date is known: see utils/first-paint.mjs.
export function useCampaignBanner() {
  const router = useRouter();
  const today = useClientToday();
  const [closed, close] = useSessionFlag(KEY);
  const path = router.pathname;
  const hiddenHere = path === CAMPAIGN.path || isQuietPath(path) || path.startsWith('/education/') || path === '/404';
  const phase = today ? campaignPhase(dateFor(today)) : 'ended';
  const show = Boolean(today) && !closed && phase !== 'ended' && !hiddenHere;
  return { show, close, today, pending: !today && !hiddenHere };
}

// The strip as it appears in the static HTML. The stylesheet shows it only when
// the first-paint script says the campaign is on, with the matching wording.
function PendingBanner() {
  return (
    <aside className="campaign-banner is-pending-banner" aria-label="30-Day Barcode Challenge">
      <p>
        <strong className="if-upcoming">{`The 30-Day Barcode Challenge starts ${CAMPAIGN.launchLabel}.`}</strong>
        <strong className="if-live">The 30-Day Barcode Challenge is under way.</strong>
        {' '}<span>Create your free account to unlock the full guide and tools.</span>
        <span className="campaign-banner__count" />
      </p>
      <Link className="campaign-banner__cta" href={challengeCta().href} onClick={rememberChallengeIntent}>{GUEST_JOIN_LABEL}</Link>
      <button type="button" className="campaign-banner__close" aria-label="Hide this message">×</button>
    </aside>
  );
}

// One slim, dismissible strip below the navigation. Registered participants
// see their confirmation instead of another invitation to register.
export default function CampaignBanner({ banner }) {
  const { user, member } = useAuth();
  if (banner.pending) return <PendingBanner />;
  if (!banner.show) return null;
  const status = user ? member?.challenge?.status : null;
  const registered = isTakingPart(status);
  const cta = challengeCta({ signedIn: Boolean(user), status });
  const now = dateFor(banner.today);
  const live = campaignPhase(now) === 'live';
  const start = member?.challenge?.startDate;
  const ownStart = start && start !== CAMPAIGN.launchDate ? new Date(`${start}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '';
  const countdown = registered && (live || status === 'completed') ? '' : countdownLabel(now);
  return (
    <aside className="campaign-banner" aria-label="30-Day Barcode Challenge">
      <p>
        <strong>{registered ? (status === 'completed' ? 'You completed the 30-Day Barcode Challenge.' : 'You’re registered for the 30-Day Barcode Challenge.') : (live ? 'The 30-Day Barcode Challenge is under way.' : `The 30-Day Barcode Challenge starts ${CAMPAIGN.launchLabel}.`)}</strong>
        {' '}<span>{registered ? (status === 'completed' ? 'Your results, certificate and resources are in My Barcode.' : live ? 'Your daily plan and check-ins are in My Barcode.' : ownStart ? `Your chosen start date is ${ownStart}.` : `We start together on ${CAMPAIGN.launchLabel}.`) : 'Create your free account to unlock the full guide and tools.'}</span>
        {countdown && <span className="campaign-banner__count">{countdown}</span>}
      </p>
      <Link className="campaign-banner__cta" href={cta.href} onClick={user ? undefined : rememberChallengeIntent}>{cta.label}</Link>
      <button type="button" className="campaign-banner__close" onClick={banner.close} aria-label="Hide this message">×</button>
    </aside>
  );
}
