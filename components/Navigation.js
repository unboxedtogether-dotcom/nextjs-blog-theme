import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { signOutCompletely } from '../utils/sign-out';
import { joinHref, loginHref } from '../utils/membership-prompt';
import { coreNavigation,defaultNavigation,isCurrent,navigationOptions,updateLegacyNavigation } from '../utils/site-navigation';
import { useAuth } from './auth/auth-context';
import { knowledgePreview, useLevel } from '../utils/knowledge/client';
import BrandLogo from './BrandLogo';
import MiniMedal from './knowledge/MiniMedal';
import MemberAvatar from './members/MemberAvatar';

// The member menu: the hubs members use. Purchases, billing and membership
// live inside My Account; check-ins and forms are reached from My Health
// Journey and My Barcode. Team (admin) access is a separate link, not in this list.
const account = [['/members','My Dashboard'],['/members/profile','My Account'],['/members/library','My Library'],['/members/barcode-challenge','My Barcode'],['/members/progress','My Health Journey'],['/members/refer-a-friend','Refer a Friend']];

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

// Previews only, until The Knowledge Challenge is launched.
function KnowledgeLink({path}) {
  const level=useLevel();
  const name=level ? `The Knowledge Challenge Quiz, current level ${level}` : 'Play Quiz: The Knowledge Challenge';
  return <Link href="/knowledge-challenge" className="kc-nav" aria-label={name} aria-current={path.startsWith('/knowledge-challenge')?'page':undefined}>
    <span className="kc-nav__full">The Knowledge Challenge<span className="kc-nav__level">Level {level || 1}</span></span>
    <span className="kc-nav__short">{level ? <>Quiz<MiniMedal level={level} /></> : 'Play Quiz'}</span>
  </Link>;
}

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
  const accountLabel=user ? <span className="nav-account"><MemberAvatar name={displayName} version={member?.avatarVersion} fallbackSrc={user.pictureUrl} size="nav" decorative /><span className="nav-account__name">{displayName}</span><span className="sr-only"> – account menu</span></span> : null;
  return <header className="site-header edu-header">
    <div className="site-topbar"><BrandLogo />{user ? <Menu label={accountLabel} align>
        {knowledgePreview && <li><Link href="/members/knowledge" aria-current={router.pathname==='/members/knowledge'?'page':undefined}>My Knowledge</Link></li>}
        {account.map(([href,label]) => <li key={href}><Link href={href} aria-current={router.pathname===href?'page':undefined}>{label}</Link></li>)}
        <li><button type="button" onClick={() => signOutCompletely()}>Sign Out</button></li>
    </Menu> : <div className={`nav-guest${loading?' is-checking':''}`}><Link href={loginHref(router.asPath)}>Sign In</Link><Link className="nav-guest__join" href={joinHref(router.asPath)}>Join for Free</Link></div>}{user && member?.isAdmin && <Link className="edu-team-link" href="/members/admin" aria-current={router.pathname==='/members/admin'?'page':undefined}>Team area</Link>}</div>
    <nav className="edu-main-nav" aria-label="Main navigation">
      {knowledgePreview && <KnowledgeLink path={router.pathname} />}
      {[...core.slice(0,2),...(first?[first]:[]),core[2],...rest].map((link) => <NavLink key={link.href} link={link} path={router.pathname} />)}
      {links.some((link) => link.group==='explore') && <Menu label="Explore" align>{links.filter((link) => link.group==='explore').map((link) => <li key={link.href}><NavLink link={link} path={router.pathname} /></li>)}</Menu>}
    </nav>
  </header>;
}
