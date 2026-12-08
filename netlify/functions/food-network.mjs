import { getDatabase } from '@netlify/database';
import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { geocodeUk } from './_shared/geocode.mjs';
import { deliverQueuedEmails, queueEmail } from './_shared/email.mjs';
import { ensureProfile } from './_shared/member-access.mjs';
import {
  cleanCategories, cleanProducts, imageType, loadCriteria, loadPublishedSupplier, loadPublishedSuppliers, optionalText, photoIsPublic,
  photoStore, publicSupplier, storePhotos, text, validEmail,
} from './_shared/food-network-store.mjs';
import { distanceMiles, distanceOptions } from '../../utils/food-network.mjs';

const db = getDatabase();
const json = (body, status = 200, headers = {}) => Response.json(body, { status, headers });
const publicCache = { 'Cache-Control': 'public, max-age=60' };
const noStore = { 'Cache-Control': 'no-store' };

// Public directory search. Only published, approved suppliers are returned.
// A location is used for this one calculation and never stored.
async function search(url) {
  const params = url.searchParams;
  const radius = distanceOptions.includes(Number(params.get('radius'))) ? Number(params.get('radius')) : 25;
  let origin = null;
  const lat = Number(params.get('lat'));
  const lng = Number(params.get('lng'));
  if (params.has('lat') && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    // Rounded to about 1 km: enough for distances, not a precise position.
    origin = { lat: Math.round(lat * 100) / 100, lng: Math.round(lng * 100) / 100, label: 'your approximate location' };
  } else if (params.get('q')) {
    try {
      origin = await geocodeUk(params.get('q'));
    } catch (error) {
      console.error('Geocoding failed', error.message);
      return json({ error: 'Location search is unavailable just now. Please try again shortly.' }, 503, noStore);
    }
    if (!origin) return json({ error: 'We could not find that postcode or place. Please check it and try again.', notFound: true }, 404, noStore);
  }
  const category = params.get('category');
  const product = params.get('product');
  const practice = params.get('practice');
  const rows = await loadPublishedSuppliers();
  const suppliers = rows
    .filter((row) => !category || row.categories.includes(category))
    .filter((row) => !product || row.products.some((item) => item.toLowerCase() === product.toLowerCase()))
    .filter((row) => !practice || (row.practices || []).some((item) => item.key === practice))
    .map((row) => ({ ...publicSupplier(row), distance: origin ? distanceMiles(origin, { lat: row.latitude, lng: row.longitude }) : null }))
    .filter((row) => !origin || row.distance <= radius)
    .sort((a, b) => (origin ? a.distance - b.distance : a.businessName.localeCompare(b.businessName)));
  return json({ origin: origin ? { lat: origin.lat, lng: origin.lng, label: origin.label } : null, radius, suppliers, total: rows.length }, 200, origin ? noStore : publicCache);
}

async function photo(url) {
  const key = url.searchParams.get('key') || '';
  if (!/^(suppliers|applications)\/[0-9a-f-]{36}$/.test(key) || !(await photoIsPublic(key))) return new Response(null, { status: 404 });
  const data = await photoStore().get(key, { type: 'arrayBuffer' });
  if (!data) return new Response(null, { status: 404 });
  return new Response(data, {
    headers: {
      'Content-Type': imageType(new Uint8Array(data)) || 'application/octet-stream',
      'Cache-Control': 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
}

async function notifyTeam(kind, businessName) {
  const id = await queueEmail({ kind: 'food_network_admin_notice', to: process.env.FOOD_NETWORK_NOTIFY_EMAIL || 'support@unboxedtogether.com', payload: { kind, businessName }, requestedBy: 'system' });
  if (id) await deliverQueuedEmails({ ids: [id] }).catch((error) => console.error('Team notice not sent', error.message));
}

// Supplier application (no account needed). Multipart, so photos can be attached.
async function apply(request) {
  verifyRequestOrigin(request);
  const form = await request.formData().catch(() => null);
  if (!form) return json({ error: 'Please complete the form and try again.' }, 422);
  // Honeypot and a minimum fill time keep most automated spam out.
  if (text(form.get('website_confirm'))) return json({ ok: true });
  const started = Number(form.get('started_at'));
  if (Number.isFinite(started) && Date.now() - started < 3000) return json({ error: 'Please take a moment to check the form, then submit again.' }, 422);

  const businessName = text(form.get('businessName'), 120);
  const contactEmail = text(form.get('contactEmail'), 254).toLowerCase();
  const categories = cleanCategories(form.getAll('categories'));
  const errors = [];
  if (businessName.length < 2) errors.push('Please enter the business name.');
  if (!text(form.get('contactName'), 120)) errors.push('Please enter a contact name.');
  if (!validEmail(contactEmail)) errors.push('Please enter a valid email address.');
  if (!text(form.get('address'), 400)) errors.push('Please enter the business address.');
  if (!categories.length) errors.push('Please choose at least one supplier category.');
  if (form.get('publishPermission') !== 'yes') errors.push('Please confirm we may publish the business information we agree with you.');
  if (errors.length) return json({ error: errors.join(' ') }, 422);

  let photoKeys = [];
  try {
    photoKeys = await storePhotos(form.getAll('photos'), 'applications');
  } catch (error) {
    return json({ error: error.message }, error.status || 422);
  }
  const details = {
    socialMedia: text(form.get('socialMedia'), 400),
    products: cleanProducts(form.getAll('products')),
    otherProducts: text(form.get('otherProducts'), 400),
    productionMethods: text(form.get('productionMethods'), 3000),
    animalFeed: text(form.get('animalFeed'), 2000),
    soilManagement: text(form.get('soilManagement'), 2000),
    sourcing: text(form.get('sourcing'), 2000),
    accreditations: text(form.get('accreditations'), 1000),
    reasons: text(form.get('reasons'), 2000),
  };
  await db.sql`
    INSERT INTO supplier_applications (kind, business_name, categories, location, postal_code, contact_name, contact_email, contact_phone, website, details, photo_keys, publish_permission)
    VALUES ('application', ${businessName}, ${categories}, ${text(form.get('address'), 400)}, ${optionalText(form.get('postcode'), 12)},
      ${text(form.get('contactName'), 120)}, ${contactEmail}, ${optionalText(form.get('phone'), 40)}, ${optionalText(form.get('website'), 300)},
      ${JSON.stringify(details)}::jsonb, ${photoKeys}, TRUE)
  `;
  const receipt = await queueEmail({ kind: 'supplier_application_received', to: contactEmail, payload: { contactName: text(form.get('contactName'), 60), businessName }, requestedBy: 'system' });
  if (receipt) await deliverQueuedEmails({ ids: [receipt] }).catch((error) => console.error('Application receipt not sent', error.message));
  await notifyTeam('application', businessName);
  return json({ ok: true }, 201);
}

// Member nominations need a signed-in account, which keeps spam out and
// lets the team say thank you.
async function recommend(request) {
  verifyRequestOrigin(request);
  const user = await getUser();
  if (!user) return json({ error: 'Please log in to recommend a supplier.' }, 401);
  await ensureProfile(user);
  const body = await request.json().catch(() => ({}));
  const businessName = text(body.businessName, 120);
  const location = text(body.location, 300);
  const reason = text(body.reason, 2000);
  const categories = cleanCategories(body.categories || []);
  if (businessName.length < 2 || !location || !reason || !categories.length) {
    return json({ error: 'Please give the supplier name, location, category and why you recommend them.' }, 422);
  }
  const [recent] = await db.sql`
    SELECT COUNT(*)::int AS total FROM supplier_applications WHERE submitted_by_user_id = ${user.id} AND submitted_at > NOW() - INTERVAL '1 day'
  `;
  if (recent.total >= 10) return json({ error: 'Thank you! You have sent lots of recommendations today. Please try again tomorrow.' }, 429);
  await db.sql`
    INSERT INTO supplier_applications (kind, business_name, categories, location, website, details, submitted_by_user_id)
    VALUES ('nomination', ${businessName}, ${categories}, ${location}, ${optionalText(body.contact, 300)},
      ${JSON.stringify({ reason, comments: text(body.comments, 2000) })}::jsonb, ${user.id})
  `;
  await notifyTeam('nomination', businessName);
  return json({ ok: true }, 201);
}

export default async function foodNetwork(request) {
  const url = new URL(request.url);
  const route = url.pathname.replace('/api/food-network/', '');
  try {
    if (request.method === 'GET') {
      if (route === 'search') return await search(url);
      if (route === 'photo') return await photo(url);
      if (route === 'criteria') return json(await loadCriteria(), 200, publicCache);
      if (route === 'supplier') {
        const row = await loadPublishedSupplier(url.searchParams.get('slug'));
        return row ? json({ supplier: publicSupplier(row, { full: true }) }, 200, publicCache) : json({ error: 'Supplier not found.' }, 404);
      }
    }
    if (request.method === 'POST') {
      if (route === 'apply') return await apply(request);
      if (route === 'recommend') return await recommend(request);
    }
    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    if (error?.name === 'InvalidOriginError' || /origin/i.test(error?.message || '')) return json({ error: 'Request blocked.' }, 403);
    throw error;
  }
}

export const config = { path: ['/api/food-network/search', '/api/food-network/photo', '/api/food-network/criteria', '/api/food-network/supplier', '/api/food-network/apply', '/api/food-network/recommend'] };
