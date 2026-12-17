import { publicProduct, query } from './_shared/education.mjs';

// Public pages for search engines. Member, team, sign-in and API addresses
// are deliberately left out (and blocked in robots.txt).
const pages = [
  ['/', 'weekly', '1.0'],
  ['/barcode-challenge', 'weekly', '0.9'],
  ['/additives', 'weekly', '0.8'],
  ['/education', 'weekly', '0.8'],
  ['/book', 'monthly', '0.7'],
  ['/local-food-network', 'weekly', '0.6'],
  ['/meet-the-team', 'monthly', '0.6'],
  ['/story', 'monthly', '0.5'],
  ['/brainz', 'monthly', '0.5'],
  ['/community', 'monthly', '0.5'],
  ['/join-us', 'monthly', '0.4'],
  ['/socials', 'monthly', '0.3'],
  ['/membership', 'monthly', '0.4'],
  ['/privacy', 'yearly', '0.2'],
  ['/terms', 'yearly', '0.2'],
];

const escape = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export default async function sitemap() {
  const origin = 'https://unboxedtogether.com';
  let products = [];
  try {
    products = await query(`SELECT p.slug FROM education_products p WHERE ${publicProduct} ORDER BY p.position, p.title`);
  } catch (error) {
    console.error('Sitemap: catalogue unavailable', error?.message || '');
  }
  const urls = [
    ...pages.map(([path, changefreq, priority]) => `<url><loc>${origin}${path}</loc><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`),
    ...products.map((product) => `<url><loc>${origin}/education/${escape(product.slug)}</loc><changefreq>monthly</changefreq><priority>0.7</priority></url>`),
  ];
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', 'Netlify-CDN-Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400' },
  });
}

export const config = { path: '/sitemap.xml' };
