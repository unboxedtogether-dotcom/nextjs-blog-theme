// Every public destination, shown in the header on every public page.
// Two balanced rows: what you can explore and use, then who we are and how to
// stay in touch. `mid` and `short` are shorter labels for tablet and phone
// widths so everything stays visible without shrinking text.
export const navRows = [
  [
    { href: '/', label: 'Home' },
    { href: '/additives', label: 'Food Database', short: 'Database', match: ['/additives', '/ingredients'] },
    { href: '/book', label: 'The Book', short: 'Book' },
    { href: '/barcode-challenge', label: 'Barcode Challenge', mid: 'Challenge', short: 'Challenge' },
    { href: '/community', label: 'Community' },
    { href: '/join-us', label: 'Help Shape Us', short: 'Help Shape', match: ['/join-us'] },
  ],
  [
    { href: '/story', label: 'Our Story' },
    { href: '/meet-the-team', label: 'Meet Lee & Trisha', short: 'Meet the Team' },
    { href: '/brainz', label: 'Brainz Magazine', mid: 'Brainz', short: 'Brainz' },
    { href: '/#our-app', label: 'Our App' },
    { href: '/socials', label: 'Socials' },
    { href: '#footer', label: 'Contact', anchor: true },
  ],
];

export const navigationOptions = [...navRows.flat(), {href:'/education',label:'Library',match:['/education']}, {href:'/local-food-network',label:'Local Food Network',match:['/local-food-network']}];
export const coreNavigation = ['/', '/additives', '/education'];
export const defaultNavigation = navigationOptions.filter((link) => !coreNavigation.includes(link.href)).map((link) => ({ ...link, group:link.href==='/barcode-challenge'?'main':'explore', featured:link.href==='/barcode-challenge' }));

export function updateLegacyNavigation(links) {
  if (links.some((link) => link.href === '/meet-the-team')) {
    return links.filter((link) => link.href !== '/trisha-britton');
  }
  return links.map((link) => link.href === '/trisha-britton'
    ? { ...link, href: '/meet-the-team', label: 'Meet the Team' }
    : link);
}

export function isCurrent(link, pathname) {
  if (link.anchor || link.href.includes('#')) return false;
  if (link.match) return link.match.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
  return pathname === link.href;
}
