import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { signOutCompletely } from '../utils/sign-out';
import { joinHref, loginHref } from '../utils/membership-prompt';
import { coreNavigation,defaultNavigation,isCurrent,navigationOptions,updateLegacyNavigation } from '../utils/site-navigation';
import { useAuth } from './auth/auth-context';
import BrandLogo from './BrandLogo';
import MemberAvatar from './members/MemberAvatar';

// The member menu: the hubs members use. Purchases, billing and membership
// live inside My Account; check-ins and forms are reached from My Progress
// and My Barcode. Team (admin) access is a separate link, not in this list.
const account = [['/members','My Dashboard'],['/members/profile','My Account'],['/members/library','My Library'],['/members/barcode-challenge','My Barcode'],['/members/progress','My Progress'],['/members/refer-a-friend','Refer a Friend']];

function Menu({label,children,align}) {
  const ref=useRef(null);
  const summary=useRef(null);
  const router=useRouter();
  useEffect(() => {
    const close=() => { if (ref.current) ref.current.open=false; };
    const outside=(event) => {if (!ref.current?.contains(event.target)) close();};
    const key=(event) => {if (event.key==='Escape' && ref.current?.open) { const focus=ref.current.contains(document.activeElement); close(); if (focus) summary.current?.focus(); }};
    document.addEventListener('pointerdown',outside);
    document.addEventListener('keydown',key);
    router.events.on('routeChangeStart',close);
    router.events.on('hashChangeStart',close);
    return () => {document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);router.events.off('routeChangeStart',close);router.events.off('hashChangeStart',close);};
  },[router.events]);
  return <details className={`edu-menu${align?' edu-menu--right':''}`} ref={ref}><summary ref={summary}>{label}<span className="nav-caret" aria-hidden="true" /></summary><ul className="edu-menu-list">{children}</ul></details>;
}

const NavLink = ({link,path}) => <Link href={link.href} aria-current={isCurrent(link,path)?'page':undefined} className={link.featured?'edu-nav-featured':undefined}>{link.label}</Link>;

export default function Navigation() {
  const router=useRouter();
  const {user, loading, member}=useAuth();
  const [links,setLinks]=useState(defaultNavigation);
  useEffect(() => {
    const controller=new AbortController();
    fetch('/api/education/navigation',{signal:controller.signal}).then((response) => response.json()).then((data) => {if (Array.isArray(data.links)) setLinks(updateLegacyNavigation(data.links));}).catch(() => {});
    return () => controller.abort();
  },[router.asPath]);
  const core=coreNavigation.map((href) => navigationOptions.find((link) => link.href===href));
  const featured=links.filter((link) => link.group==='main');
  const [first,...rest]=featured;
  const displayName=member?.name || user?.name || user?.email?.split('@')[0] || 'My Account';
  const accountLabel=user ? <span className="nav-account"><MemberAvatar name={displayName} version={member?.avatarVersion} fallbackSrc={user.pictureUrl} size="nav" decorative /><span className="nav-account__name">{displayName}</span><span className="sr-only"> – account menu</span></span> : "Sign In / Join";
  return <header className="site-header edu-header">
    <div className="site-topbar"><BrandLogo /><Menu label={accountLabel} align>
      {loading ? <li className="edu-menu-status">Checking account…</li> : user ? <>
        {account.map(([href,label]) => <li key={href}><Link href={href} aria-current={router.pathname===href?'page':undefined}>{label}</Link></li>)}
        <li><button type="button" onClick={() => signOutCompletely()}>Sign Out</button></li>
      </> : <><li><Link href={joinHref(router.asPath)}>Join for Free</Link></li><li><Link href={loginHref(router.asPath)}>Sign In</Link></li></>}
    </Menu>{user && member?.isAdmin && <Link className="edu-team-link" href="/members/admin" aria-current={router.pathname==='/members/admin'?'page':undefined}>Team area</Link>}</div>
    <nav className="edu-main-nav" aria-label="Main navigation">
      {[...core.slice(0,2),...(first?[first]:[]),core[2],...rest].map((link) => <NavLink key={link.href} link={link} path={router.pathname} />)}
      {links.some((link) => link.group==='explore') && <Menu label="Explore" align>{links.filter((link) => link.group==='explore').map((link) => <li key={link.href}><NavLink link={link} path={router.pathname} /></li>)}</Menu>}
    </nav>
  </header>;
}
