import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '../auth/auth-context';
import { BrandImage } from '../BrandLogo';
import { hasHadAccount } from '../../utils/member-cookie';
import {
  INVITE_DELAY_MS, bannerClosed, closeBanner, dismissInvite, hasDismissedInvite, inviteIsDue, isQuietPath, joinHref, loginHref, markInviteSeen,
} from '../../utils/membership-prompt';

// Only benefits that work today. Upcoming ones are labelled separately.
const inviteBenefits = [
  'Your own personal wellbeing dashboard and member profile.',
  'A short weekly check-in covering sleep, mood, energy, focus, food habits and movement.',
  'A private record of your progress, so you can recognise patterns over time.',
  'Opportunities to help shape the future of Unboxed Together.',
];
const inviteComing = 'Also explore the free 30-Day Barcode Challenge. A food journal and community spaces are planned.';

// Banner wording by section. Chosen from the page address only, never from member data.
const bannerMessages = [
  { match: ['/additives', '/ingredients'], title: 'Go beyond the ingredient label.', text: 'Join for free and use your own member dashboard to notice how food habits, sleep, mood and energy change for you over time.' },
  { match: ['/barcode-challenge'], title: 'Turn 30 days into a better understanding of your food.', text: 'Join the free 30-Day Barcode Challenge and get the Barcode Challenge Free Information Guide.' },
  { match: ['/book'], title: 'Continue the journey beyond the book.', text: 'Become a free member and put food awareness into practice with your own weekly check-ins.' },
  { match: ['/community'], title: 'Find people who understand your journey.', text: 'Become part of a community built around shared experiences, education and wellbeing.' },
  { match: ['/brainz'], title: 'Keep learning with Unboxed Together.', text: 'Join for free and discover our growing educational resources and insights.' },
  { match: ['/story', '/meet-the-team'], title: 'Our story is only the beginning.', text: 'Become part of the next chapter of Unboxed Together. Membership is free.' },
];
const defaultBanner = { title: 'Understanding yourself starts here.', text: 'Join Unboxed Together for free and discover a different approach to food and wellbeing.' };
const bannerFor = (pathname) => bannerMessages.find((item) => item.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) || defaultBanner;

// True while the visitor is in the middle of something we should not interrupt.
function visitorIsBusy(lastTyped) {
  if (typeof document === 'undefined') return true;
  if (document.visibilityState === 'hidden') return true;
  if (/(?:confirmation|recovery|invite|email_change|access)_token=/.test(window.location.hash)) return true;
  const active = document.activeElement;
  if (active && (active.matches('input, textarea, select, [contenteditable="true"]') || active.closest('form'))) return true;
  if (document.querySelector('[aria-modal="true"], dialog[open]')) return true;
  return Date.now() - lastTyped < 4000;
}

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

function InviteDialog({ onJoin, onSkip, here }) {
  const dialogRef = useRef(null);
  const [never, setNever] = useState(false);
  const neverRef = useRef(false);

  useEffect(() => {
    const previous = document.activeElement;
    const app = document.getElementById('__next');
    if (app) app.inert = true;
    dialogRef.current?.querySelector('h2')?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') { event.preventDefault(); onSkip(neverRef.current); return; }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const items = [...dialogRef.current.querySelectorAll(FOCUSABLE)];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (app) app.inert = false;
      if (previous && typeof previous.focus === 'function') previous.focus({ preventScroll: true });
    };
  }, [onSkip]);

  return createPortal(
    <div className="invite-overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onSkip(never); }}>
      <div ref={dialogRef} className="invite-dialog" role="dialog" aria-modal="true" aria-labelledby="invite-title" aria-describedby="invite-intro">
        <button type="button" className="invite-close" onClick={() => onSkip(never)} aria-label="Close the membership invitation">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
        </button>
        <div className="invite-head">
          <BrandImage variant="symbol" alt="" className="invite-mark" sizes="48px" />
          <p className="invite-kicker">Welcome to Unboxed Together</p>
        </div>
        <h2 id="invite-title" tabIndex={-1}>A better understanding of you starts here.</h2>
        <p id="invite-intro" className="invite-intro">Discover what&rsquo;s in your food, understand your everyday habits and become part of a community that wants to see you thrive.</p>
        <p className="invite-list-title">Your free membership gives you:</p>
        <ul className="invite-benefits">
          {inviteBenefits.map((item) => <li key={item}>{item}</li>)}
        </ul>
        <p className="invite-coming">{inviteComing}</p>
        <p className="invite-free">No subscription. No payment details required.</p>
        <div className="invite-actions">
          <Link href={joinHref(here)} className="ut-btn ut-btn--primary" onClick={onJoin}>Join for free</Link>
          <button type="button" className="ut-btn ut-btn--secondary" onClick={() => onSkip(never)}>Skip for now</button>
        </div>
        <div className="invite-foot">
          <p>Already a member? <Link href={loginHref(here)} className="text-link" onClick={onJoin}>Log in</Link></p>
          <label className="invite-never"><input type="checkbox" checked={never} onChange={(event) => { neverRef.current = event.target.checked; setNever(event.target.checked); }} /> Don&rsquo;t show this again</label>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function MemberBanner({ pathname, here, returning, onClose }) {
  const message = returning
    ? { title: 'Welcome back to Unboxed Together.', text: 'Log in to see your dashboard, check-ins and progress.' }
    : bannerFor(pathname);
  return (
    <aside className="member-banner" aria-label="Free membership">
      <div className="site-container member-banner__inner">
        <div className="member-banner__copy">
          <p className="member-banner__title">{message.title}</p>
          <p className="member-banner__text">{message.text}</p>
        </div>
        <div className="member-banner__actions">
          {returning ? (
            <>
              <Link href={loginHref(here)} className="ut-btn ut-btn--primary member-banner__btn">Log in</Link>
              <Link href={joinHref(here)} className="member-banner__login">New here? Join for free</Link>
            </>
          ) : (
            <>
              <Link href={joinHref(here)} className="ut-btn ut-btn--primary member-banner__btn">Join for free</Link>
              <Link href={loginHref(here)} className="member-banner__login">Log in</Link>
            </>
          )}
          <button type="button" className="member-banner__close" onClick={onClose} aria-label="Hide this membership message for this visit">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>
          </button>
        </div>
      </div>
    </aside>
  );
}

// Survives page changes (each page renders its own Layout), so the banner does
// not flicker and the pop-up timer does not restart on every click.
const session = { known: false, returning: false, banner: false, deadline: 0 };

// Guest-only invitation system shared by every public page (rendered from Layout).
// Waits for the Netlify Identity session to resolve, so signed-in members never
// see guest prompts, not even briefly while the page loads.
export default function MembershipInvite({ suppressBanner=false }) {
  const router = useRouter();
  const { user, loading } = useAuth();
  const guest = !loading && !user;
  const [ready, setReady] = useState(() => guest && session.known);
  const [showDialog, setShowDialog] = useState(false);
  const [showBanner, setShowBanner] = useState(() => guest && session.known && session.banner);
  const [returning, setReturning] = useState(() => session.returning);
  const lastTyped = useRef(0);
  const pathname = router.pathname;
  // The challenge page has its own join button, so a second one only competes.
  const quiet = isQuietPath(pathname) || pathname==='/education/[slug]' || pathname==='/barcode-challenge';

  const updateBanner = (value) => { session.banner = value; setShowBanner(value); };

  useEffect(() => {
    if (!guest) {
      session.known = false;
      setReady(false); setShowDialog(false); setShowBanner(false);
      return;
    }
    const wasMember = hasHadAccount();
    session.returning = wasMember;
    session.known = true;
    setReturning(wasMember);
    updateBanner(!bannerClosed() && (wasMember || hasDismissedInvite()));
    setReady(true);
  }, [guest]);

  useEffect(() => {
    const note = () => { lastTyped.current = Date.now(); };
    document.addEventListener('keydown', note, true);
    document.addEventListener('input', note, true);
    return () => { document.removeEventListener('keydown', note, true); document.removeEventListener('input', note, true); };
  }, []);

  // The pop-up: once, after the visitor has had time to look around. People
  // who have logged in on this device before get the login-led banner instead.
  useEffect(() => {
    if (!ready || quiet || suppressBanner || returning || showDialog || !inviteIsDue()) return undefined;
    if (!session.deadline) session.deadline = Date.now() + INVITE_DELAY_MS;
    let timer = window.setTimeout(function attempt() {
      if (!inviteIsDue()) return;
      if (visitorIsBusy(lastTyped.current)) { timer = window.setTimeout(attempt, 3000); return; }
      markInviteSeen();
      setShowDialog(true);
    }, Math.max(0, session.deadline - Date.now()));
    return () => window.clearTimeout(timer);
  }, [ready, quiet, suppressBanner, returning, showDialog]);

  const skip = useCallback((never) => {
    dismissInvite({ never });
    setShowDialog(false);
    updateBanner(!bannerClosed());
  }, []);
  const join = useCallback(() => { dismissInvite(); setShowDialog(false); }, []);

  if (!ready || !guest) return null;
  return (
    <>
      {showBanner && !quiet && !suppressBanner && (
        <MemberBanner pathname={pathname} here={router.asPath} returning={returning} onClose={() => { closeBanner(); updateBanner(false); }} />
      )}
      {showDialog && !quiet && !suppressBanner && <InviteDialog onJoin={join} onSkip={skip} here={router.asPath} />}
    </>
  );
}
