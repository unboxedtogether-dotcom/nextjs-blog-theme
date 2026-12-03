import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { signOutCompletely } from '../utils/sign-out';
import { hasHadAccount } from '../utils/member-cookie';
import { joinHref, loginHref } from '../utils/membership-prompt';
import { isCurrent, navRows } from '../utils/site-navigation';
import { useAuth } from './auth/AuthProvider';
import BrandLogo from './BrandLogo';
import MemberAvatar from './members/MemberAvatar';

// Closes the account menu on outside click or Escape.
function useDismiss(open, setOpen) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onClick = (event) => { if (ref.current && !ref.current.contains(event.target)) setOpen(false); };
    const onKey = (event) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('mousedown', onClick); document.removeEventListener('keydown', onKey); };
  }, [open, setOpen]);
  return ref;
}

function NavLabel({ link }) {
  return (
    <>
      <span className="nav-label nav-label--full">{link.label}</span>
      <span className="nav-label nav-label--mid">{link.mid || link.label}</span>
      <span className="nav-label nav-label--short">{link.short || link.mid || link.label}</span>
    </>
  );
}

function MemberMenu({ memberName, member }) {
  const [open, setOpen] = useState(false);
  const ref = useDismiss(open, setOpen);
  const router = useRouter();
  const current = (href) => (router.pathname === href ? 'page' : undefined);
  useEffect(() => {
    const close = () => setOpen(false);
    router.events.on('routeChangeStart', close);
    return () => router.events.off('routeChangeStart', close);
  }, [router.events]);

  return (
    <div className="nav-member" ref={ref}>
      <button type="button" className="nav-member__button" aria-expanded={open} aria-controls="nav-member-menu" onClick={() => setOpen((value) => !value)}>
        <MemberAvatar name={memberName} version={member?.avatarVersion} size="sm" />
        <span className="nav-member__name">{memberName}</span>
        <span className="sr-only"> — account menu</span>
        <span aria-hidden="true" className="nav-caret" />
      </button>
      <ul id="nav-member-menu" className={`nav-dropdown nav-dropdown--right${open ? ' is-open' : ''}`}>
        <li><Link href="/members" aria-current={current('/members')}>My Dashboard</Link></li>
        <li><Link href="/members/profile" aria-current={current('/members/profile')}>My Profile</Link></li>
        <li><Link href="/members/progress" aria-current={current('/members/progress')}>My Progress</Link></li>
        <li><Link href="/members/refer-a-friend" aria-current={current('/members/refer-a-friend')}>Refer a Friend</Link></li>
        {member?.isAdmin && <li><Link href="/members/admin" aria-current={current('/members/admin')}>Admin / Team area</Link></li>}
        <li><button type="button" onClick={() => signOutCompletely()}>Log Out</button></li>
      </ul>
    </div>
  );
}

export default function Navigation() {
  const router = useRouter();
  const { user, loading, member } = useAuth();
  const memberName = member?.name || user?.name || user?.email?.split('@')[0] || 'My profile';
  // Only read once the login state is known, which is always in the browser.
  const returning = !loading && !user && hasHadAccount();
  const here = router.asPath;

  return (
    <header className="site-header">
      <div className="site-topbar">
        <BrandLogo />
        {/* Account controls sit apart from the page links. Nothing shows until the
            login state is known, so members never see a sign-up prompt flash. */}
        <div className="nav-account" aria-label="Member account" role="group">
          {loading ? <span className="nav-account__pending" aria-hidden="true" /> : user ? (
            <>
              <span className="nav-welcome">Welcome back</span>
              <Link href="/members" className="nav-dashboard" aria-current={router.pathname === '/members' ? 'page' : undefined}>My Dashboard</Link>
              <MemberMenu memberName={memberName} member={member} />
            </>
          ) : returning ? (
            <>
              <Link href={joinHref(here)} className="nav-login">Join free</Link>
              <Link href={loginHref(here)} className="nav-join">Log in</Link>
            </>
          ) : (
            <>
              <Link href={loginHref(here)} className="nav-login">Log in</Link>
              <Link href={joinHref(here)} className="nav-join">Join for free</Link>
            </>
          )}
        </div>
      </div>

      <nav className="site-nav" aria-label="Main">
        {navRows.map((row, index) => (
          <ul key={index} className="nav-row">
            {row.map((link) => (
              <li key={link.href}>
                {link.anchor
                  ? <a href={link.href}><NavLabel link={link} /></a>
                  : <Link href={link.href} aria-current={isCurrent(link, router.pathname) ? 'page' : undefined}><NavLabel link={link} /></Link>}
              </li>
            ))}
          </ul>
        ))}
      </nav>
    </header>
  );
}
