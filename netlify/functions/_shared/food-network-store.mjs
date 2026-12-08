import { getDatabase } from '@netlify/database';
import { getStore } from '@netlify/blobs';
import { categoryLabel, practiceLabel, productOptions, safeUrl, supplierCategories } from '../../../utils/food-network.mjs';

const db = getDatabase();
// Private store: photos are only served through the food network functions,
// and only for published listings (or to an authorised admin).
export const photoStore = () => getStore({ name: 'food-network-photos', consistency: 'strong' });
export const MAX_PHOTO_BYTES = 4 * 1024 * 1024;

export function imageType(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
  if (String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' && String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP') return 'image/webp';
  return null;
}

export const text = (value, max = 500) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
export const optionalText = (value, max = 500) => text(value, max) || null;
export const validEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 254;
export const cleanCategories = (values) => [...new Set((Array.isArray(values) ? values : [values]).filter((value) => categoryLabel[value]))];
export const cleanProducts = (values) => [...new Set((Array.isArray(values) ? values : []).map((value) => text(value, 40)).filter(Boolean))].slice(0, 30);
export const cleanPractices = (values) => (Array.isArray(values) ? values : [])
  .filter((item) => item && practiceLabel[item.key] && ['verified', 'declared'].includes(item.basis))
  .map((item) => ({ key: item.key, basis: item.basis }));
export const cleanAccreditations = (values) => (Array.isArray(values) ? values : [])
  .map((item) => ({ name: text(item?.name, 120), basis: item?.basis === 'verified' ? 'verified' : 'declared', reference: text(item?.reference, 120) || null }))
  .filter((item) => item.name).slice(0, 10);

const photoUrl = (key) => `/api/food-network/photo?key=${encodeURIComponent(key)}`;

// Only fields agreed for publication. Internal review data never leaves here.
export function publicSupplier(row, { full = false } = {}) {
  const base = {
    slug: row.slug,
    businessName: row.business_name,
    categories: row.categories,
    categoryLabels: row.categories.map((key) => categoryLabel[key]).filter(Boolean),
    summary: row.summary,
    town: row.town,
    region: row.region,
    postalCode: row.postal_code,
    countryCode: row.country_code,
    latitude: row.latitude,
    longitude: row.longitude,
    products: row.products,
    practices: row.practices,
    openingHours: row.opening_hours,
    website: safeUrl(row.website),
    phone: row.phone,
    photo: row.photo_keys?.[0] ? photoUrl(row.photo_keys[0]) : null,
    logo: row.logo_key ? photoUrl(row.logo_key) : null,
    localDelivery: row.local_delivery,
    onlineOrdering: row.online_ordering,
    lastReviewedAt: row.last_reviewed_at,
  };
  if (!full) return base;
  return {
    ...base,
    about: row.about,
    addressLine: row.address_line,
    email: row.email,
    socialLinks: Object.fromEntries(Object.entries(row.social_links || {}).map(([key, value]) => [key, safeUrl(value)]).filter(([, value]) => value)),
    photos: (row.photo_keys || []).map(photoUrl),
    seasonalAvailability: row.seasonal_availability,
    productionMethods: row.production_methods,
    animalFeed: row.animal_feed,
    soilManagement: row.soil_management,
    animalWelfare: row.animal_welfare,
    ingredientTransparency: row.ingredient_transparency,
    accreditations: row.accreditations,
    accessibilityInfo: row.accessibility_info,
  };
}

export const loadPublishedSuppliers = () => db.sql`SELECT * FROM food_suppliers WHERE status = 'published' ORDER BY business_name`;

export async function loadPublishedSupplier(slug) {
  if (typeof slug !== 'string' || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const [row] = await db.sql`SELECT * FROM food_suppliers WHERE slug = ${slug} AND status = 'published'`;
  return row || null;
}

export async function photoIsPublic(key) {
  const rows = await db.sql`
    SELECT 1 FROM food_suppliers WHERE status = 'published' AND (logo_key = ${key} OR ${key} = ANY(photo_keys)) LIMIT 1
  `;
  return rows.length > 0;
}

export async function loadCriteria() {
  const [row] = await db.sql`SELECT value, updated_at FROM food_network_settings WHERE key = 'acceptance_criteria'`;
  return { criteria: Array.isArray(row?.value) ? row.value : [], updatedAt: row?.updated_at || null };
}

export async function storePhotos(files, prefix) {
  const keys = [];
  for (const file of files.slice(0, 4)) {
    if (!file || typeof file.arrayBuffer !== 'function' || !file.size) continue;
    if (file.size > MAX_PHOTO_BYTES) throw Object.assign(new Error('Each photo must be under 4 MB.'), { status: 413 });
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!imageType(bytes)) throw Object.assign(new Error('Photos must be JPG, PNG or WebP images.'), { status: 415 });
    const key = `${prefix}/${crypto.randomUUID()}`;
    await photoStore().set(key, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
    keys.push(key);
  }
  return keys;
}

export { supplierCategories, productOptions };
