import { canCheckout, query } from './education.mjs';

// What a product still needs before it can be published, in plain English.
// Used by the product editor, the dashboard's Needs Attention list and
// System status, so all three agree. Drafts are allowed to be incomplete:
// only published or scheduled products that are missing something are
// reported as needing attention.
export async function productReadiness(deployment) {
  const live = deployment === 'production';
  const products = await query(`
    SELECT p.slug, p.title, p.status, p.price_type, p.summary, p.author, p.terms, p.online, p.downloadable, p.releases_at,
      price.amount, price.currency, price.stripe_product, price.stripe_price,
      (SELECT COUNT(*)::int FROM education_versions v WHERE v.product = p.slug AND v.published_at IS NOT NULL AND v.published_at <= GREATEST(now(), COALESCE(p.releases_at, now()))) AS released_editions,
      (SELECT COUNT(*)::int FROM education_versions v WHERE v.product = p.slug) AS editions
    FROM education_products p
    LEFT JOIN education_prices price ON price.product = p.slug AND price.active AND price.livemode = $1
    ORDER BY p.position, p.title
  `, [live]);
  const checkout = canCheckout(deployment);
  return products.map((product) => {
    const missing = [];
    if (!product.summary?.trim()) missing.push('a short description');
    if (!product.author?.trim()) missing.push('an author');
    if (!product.online && !product.downloadable) missing.push('a delivery method (online reading or PDF download)');
    if (!product.editions) missing.push('an uploaded edition (PDF)');
    else if (!product.released_editions) missing.push('a released edition (upload is done, but no edition has been released yet)');
    if (product.status === 'scheduled' && !product.releases_at) missing.push('a scheduled release date');
    if (product.price_type === 'paid') {
      if (!product.amount) missing.push(`a ${live ? 'live' : 'sandbox'} price`);
      if (!product.stripe_product || !product.stripe_price) missing.push(`${live ? 'live' : 'sandbox'} Stripe product and price IDs`);
      if (!product.terms?.trim()) missing.push('purchase and access terms');
      if (!checkout) missing.push(live ? 'live checkout approval and live Stripe keys' : 'Stripe sandbox keys for this environment');
    }
    const visible = ['published', 'scheduled'].includes(product.status);
    return {
      slug: product.slug,
      title: product.title,
      status: product.status,
      priceType: product.price_type,
      missing,
      ready: missing.length === 0,
      // A public listing that cannot actually be read or bought.
      needsAttention: visible && missing.length > 0,
    };
  });
}
