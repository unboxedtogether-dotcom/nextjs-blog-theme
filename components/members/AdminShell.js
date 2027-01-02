import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Icon } from './AdminUi';

// The team area menu. Every existing section keeps its original `?tab=` key,
// so bookmarked links still open the same place.
export const adminGroups = [
  { key: 'overview', label: 'Overview', icon: 'home', items: [['overview', 'Dashboard'], ['attention', 'Items requiring attention']] },
  { key: 'members', label: 'Members', icon: 'users', items: [['members', 'All members'], ['prospects', 'Prospective members'], ['questionnaires', 'Questionnaires'], ['progress', 'Member progress']] },
  {
    key: 'barcode', label: 'Barcode Challenge', icon: 'barcode',
    items: [['barcode', 'Challenge overview'], ['barcode_participation', 'Participation and registrations'], ['barcode_guide', 'Guide activity'], ['barcode_checkins', 'Check-ins and completion'], ['barcode_results', 'Results and feedback'], ['testimonials', 'Testimonials']],
  },
  { key: 'communications', label: 'Communications', icon: 'mail', items: [['messages', 'Messages'], ['emails', 'Emails and reminders'], ['referrals', 'Referrals']] },
  {
    key: 'commerce', label: 'Products & payments', icon: 'cart',
    items: [['education', 'Products and education'], ['plans', 'Membership plans'], ['sales', 'Orders and sales'], ['subscriptions', 'Subscriptions'], ['complimentary', 'Complimentary access'], ['promotions', 'Promotions and banners']],
  },
  { key: 'content', label: 'Food & content', icon: 'leaf', items: [...(process.env.NEXT_PUBLIC_KNOWLEDGE_PREVIEW === '1' ? [['knowledge', 'Knowledge Challenge']] : []), ['food', 'Food Library'], ['food_network', 'Local Food Network'], ['reviews', 'Book reviews']] },
  { key: 'settings', label: 'Team & settings', icon: 'settings', items: [['types', 'Member types'], ['access', 'Admin access'], ['audit', 'Activity and audit history'], ['navigation', 'Website navigation'], ['status', 'System status']] },
];

export const sectionIndex = Object.fromEntries(adminGroups.flatMap((group) => group.items.map(([key, label]) => [key, { key, label, group }])));

const GROUPS_KEY = 'ut-admin-menu-groups';
const COLLAPSED_KEY = 'ut-admin-menu-collapsed';
const read = (key, fallback) => {
  try { const value = window.localStorage.getItem(key); return value ? JSON.parse(value) : fallback; } catch { return fallback; }
};
const write = (key, value) => { try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ } };

function Menu({ current, onSelect, open, toggleGroup, collapsed, attention, idPrefix }) {
  return (
    <ul className="admin-menu__groups">
      {adminGroups.map((group) => {
        const active = group.items.some(([key]) => key === current);
        const expanded = !collapsed && (open[group.key] ?? (active || ['overview', 'members', 'barcode'].includes(group.key)));
        const panelId = `${idPrefix}-${group.key}`;
        return (
          <li key={group.key} className={`admin-menu__group${active ? ' is-current' : ''}`}>
            <button type="button" className="admin-menu__group-button" aria-expanded={collapsed ? undefined : expanded} aria-controls={collapsed ? undefined : panelId}
              title={collapsed ? group.label : undefined}
              onClick={() => (collapsed ? onSelect(group.items[0][0]) : toggleGroup(group.key, !expanded))}>
              <Icon name={group.icon} />
              <span className="admin-menu__text">{group.label}</span>
              {group.key === 'overview' && attention > 0 && <span className="admin-menu__badge" aria-label={`${attention} items need attention`}>{attention}</span>}
              {!collapsed && <span className={`admin-menu__chevron${expanded ? ' is-open' : ''}`}><Icon name="chevron" size={16} /></span>}
            </button>
            {expanded && (
              <ul id={panelId} className="admin-menu__items">
                {group.items.map(([key, label]) => (
                  <li key={key}>
                    <Link href={`/members/admin?tab=${key}`} className={key === current ? 'is-active' : ''} aria-current={key === current ? 'page' : undefined}
                      onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey) return; event.preventDefault(); onSelect(key); }}>
                      {label}
                      {key === 'attention' && attention > 0 && <span className="admin-menu__count">{attention}</span>}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Team area layout: a collapsible sidebar on larger screens and an
 * accessible slide-out menu on phones, with breadcrumbs above the content.
 * The open groups and collapsed state are remembered on this device.
 */
export default function AdminShell({ current, onSelect, attention = 0, crumbs = [], children, roleLabel }) {
  // The shell only renders in the browser (after the access check), so the
  // remembered menu state can be read straight away.
  const [open, setOpen] = useState(() => (typeof window === 'undefined' ? {} : read(GROUPS_KEY, {})));
  const [collapsed, setCollapsed] = useState(() => (typeof window === 'undefined' ? false : read(COLLAPSED_KEY, false)));
  const [drawer, setDrawer] = useState(false);
  const drawerRef = useRef(null);
  const menuButton = useRef(null);
  const content = useRef(null);

  const toggleGroup = useCallback((key, value) => setOpen((state) => { const next = { ...state, [key]: value }; write(GROUPS_KEY, next); return next; }), []);
  const toggleCollapsed = () => setCollapsed((value) => { write(COLLAPSED_KEY, !value); return !value; });
  const select = (key) => { setDrawer(false); onSelect(key); };

  // Slide-out menu: focus moves in, Escape closes it, focus returns to the button.
  useEffect(() => {
    if (!drawer) return undefined;
    const panel = drawerRef.current;
    panel?.querySelector('a, button')?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') { setDrawer(false); menuButton.current?.focus(); }
      if (event.key === 'Tab' && panel) {
        const focusable = [...panel.querySelectorAll('a, button')];
        if (!focusable.length) return;
        if (event.shiftKey && document.activeElement === focusable[0]) { event.preventDefault(); focusable.at(-1).focus(); }
        else if (!event.shiftKey && document.activeElement === focusable.at(-1)) { event.preventDefault(); focusable[0].focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('admin-drawer-open');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('admin-drawer-open'); };
  }, [drawer]);

  // Wide tables become readable cards on small screens: each cell is
  // labelled with its column heading, whatever section rendered it.
  useEffect(() => {
    const root = content.current;
    if (!root) return undefined;
    const label = () => {
      for (const table of root.querySelectorAll('table.admin-table')) {
        const headings = [...table.querySelectorAll('thead th')].map((th) => th.textContent.trim());
        for (const row of table.querySelectorAll('tbody tr')) {
          [...row.children].forEach((cell, index) => {
            const text = cell.colSpan > 1 ? '' : headings[index] || '';
            if (cell.getAttribute('data-label') !== text) cell.setAttribute('data-label', text);
          });
        }
      }
    };
    label();
    const observer = new MutationObserver(label);
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, []);

  const section = useMemo(() => sectionIndex[current], [current]);
  return (
    <div className={`admin-shell${collapsed ? ' is-collapsed' : ''}`}>
      <aside className="admin-sidebar" aria-label="Team area menu">
        <div className="admin-sidebar__top">
          <Link href="/members/admin" className="admin-sidebar__title" onClick={(event) => { event.preventDefault(); select('overview'); }}>
            <Icon name="home" /><span className="admin-menu__text">Team area</span>
          </Link>
          <button type="button" className="admin-sidebar__collapse" onClick={toggleCollapsed} aria-pressed={collapsed} aria-label={collapsed ? 'Expand the menu' : 'Collapse the menu'} title={collapsed ? 'Expand the menu' : 'Collapse the menu'}>
            <Icon name="collapse" size={18} />
          </button>
        </div>
        <nav aria-label="Team area sections">
          <Menu current={current} onSelect={select} open={open} toggleGroup={toggleGroup} collapsed={collapsed} attention={attention} idPrefix="side" />
        </nav>
        <div className="admin-sidebar__foot">
          {roleLabel && <p className="admin-sidebar__role">Signed in as {roleLabel}</p>}
          <Link href="/" className="admin-sidebar__site"><Icon name="external" size={18} /><span className="admin-menu__text">Back to the website</span></Link>
        </div>
      </aside>

      <div className="admin-mobilebar">
        <button ref={menuButton} type="button" className="admin-mobilebar__menu" aria-expanded={drawer} aria-controls="admin-drawer" onClick={() => setDrawer(true)}>
          <Icon name="menu" /> Menu{attention > 0 && <span className="admin-menu__badge">{attention}</span>}
        </button>
        <span className="admin-mobilebar__current">{section?.label || 'Dashboard'}</span>
      </div>
      {drawer && (
        <div className="admin-drawer" role="presentation" onClick={(event) => { if (event.target === event.currentTarget) setDrawer(false); }}>
          <div id="admin-drawer" className="admin-drawer__panel" role="dialog" aria-modal="true" aria-label="Team area menu" ref={drawerRef}>
            <div className="admin-drawer__head">
              <strong>Team area</strong>
              <button type="button" className="admin-drawer__close" onClick={() => { setDrawer(false); menuButton.current?.focus(); }} aria-label="Close the menu"><Icon name="close" /></button>
            </div>
            <nav aria-label="Team area sections">
              <Menu current={current} onSelect={select} open={open} toggleGroup={toggleGroup} collapsed={false} attention={attention} idPrefix="drawer" />
            </nav>
            <Link href="/" className="admin-sidebar__site"><Icon name="external" size={18} /> Back to the website</Link>
          </div>
        </div>
      )}

      <div className="admin-content" ref={content}>
        <nav className="admin-breadcrumbs" aria-label="Breadcrumb">
          <ol>
            <li><Link href="/members/admin" onClick={(event) => { event.preventDefault(); select('overview'); }}>Team area</Link></li>
            {section && section.key !== 'overview' && <li><span>{section.group.label}</span></li>}
            {section && section.key !== 'overview' && (crumbs.length
              ? <li><Link href={`/members/admin?tab=${section.key}`} onClick={(event) => { event.preventDefault(); select(section.key); }}>{section.label}</Link></li>
              : <li aria-current="page"><span>{section.label}</span></li>)}
            {crumbs.map((crumb, index) => <li key={crumb} aria-current={index === crumbs.length - 1 ? 'page' : undefined}><span>{crumb}</span></li>)}
          </ol>
        </nav>
        {children}
      </div>
    </div>
  );
}
