import { useEffect, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { BrandImage } from '../BrandLogo';
import { navigationOptions } from '../../utils/site-navigation';
import { useAuth } from '../auth/auth-context';
import s from './knowledge.module.css';

const cx = (...names) => names.filter(Boolean).join(' ');

// The challenge fills the screen, so it uses a slim bar of its own. The site
// menu is still one tap away.
function SiteMenu() {
  const ref = useRef(null);
  const router = useRouter();
  const { user } = useAuth();
  useEffect(() => {
    const close = () => { if (ref.current) ref.current.open = false; };
    const outside = (event) => { if (!ref.current?.contains(event.target)) close(); };
    const key = (event) => { if (event.key === 'Escape' && ref.current?.open) { close(); ref.current.querySelector('summary').focus(); } };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', key);
    router.events.on('routeChangeStart', close);
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', key); router.events.off('routeChangeStart', close); };
  }, [router.events]);
  return (
    <details className={s.menu} ref={ref}>
      <summary><span aria-hidden="true" className={s.menuIcon} />Menu</summary>
      <nav aria-label="Main navigation">
        <ul>
          <li><Link href="/knowledge-challenge" aria-current={router.pathname === '/knowledge-challenge' ? 'page' : undefined}>The Knowledge Challenge</Link></li>
          <li><Link href="/knowledge-challenge?screen=knowledge">My Knowledge</Link></li>
          {navigationOptions.filter((link) => ['/', '/additives', '/education', '/barcode-challenge', '/book', '/community', '/meet-the-team'].includes(link.href)).map((link) => <li key={link.href}><Link href={link.href}>{link.label}</Link></li>)}
          <li>{user ? <Link href="/members">My Dashboard</Link> : <Link href="/login?next=%2Fknowledge-challenge">Sign In</Link>}</li>
        </ul>
      </nav>
    </details>
  );
}

export default function Shell({ tone = 'white', title, banner = null, onExit = null, children }) {
  const blue = tone === 'blue';
  return (
    <div className={cx(s.shell, blue && s.isBlue)}>
      <Head>
        <title>{`${title ? `${title} | ` : ''}The Knowledge Challenge | Unboxed Together`}</title>
        <meta name="description" content="What’s really in your food? A preview of The Knowledge Challenge from Unboxed Together." />
        <meta name="robots" content="noindex, nofollow" key="kc-robots" />
      </Head>
      <a className="skip-link" href="#main-content">Skip to main content</a>
      <header className={s.bar}>
        <Link href="/" className={s.brand} aria-label="Unboxed Together home">{blue ? <img src="/images/knowledge-challenge/logo-white.png" alt="" width={480} height={323} /> : <BrandImage alt="" sizes="96px" priority />}</Link>
        <div className={s.barEnd}>
          {onExit && <button type="button" className={s.exit} onClick={onExit}>Save and exit</button>}
          <SiteMenu />
        </div>
      </header>
      {banner}
      <main id="main-content" className={s.main}>{children}</main>
    </div>
  );
}

export { cx };
