import { getDatabase } from '@netlify/database';
import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { authoriseAdmin, logAdminAccess, notAllowlistedMessage, withMemberAccess } from './_shared/member-access.mjs';
import {
  MAX_PHOTO_BYTES, cleanAccreditations, cleanCategories, cleanPractices, cleanProducts, imageType, loadCriteria, optionalText, photoStore, text,
} from './_shared/food-network-store.mjs';
import { geocodeUk } from './_shared/geocode.mjs';
import { applicationStatuses, safeUrl, slugify, supplierStatuses } from '../../utils/food-network.mjs';

// Local Food Network management for allowlisted admins (Identity `admin`
// role AND the database allowlist). Suppliers and ordinary members can never
// reach this, so nobody can approve their own listing.

const db = getDatabase();
const q = async (sql, params = []) => (await db.pool.query(sql, params)).rows;
const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const ok = (body, status = 200) => Response.json(body, { status, headers: noStore });
const fail = (error, status = 422) => Response.json({ error }, { status, headers: noStore });
const isId = (value) => typeof value === 'string' && /^[0-9a-f-]{36}$/i.test(value);
const appStatusKeys = applicationStatuses.map(([key]) => key);
const supplierStatusKeys = supplierStatuses.map(([key]) => key);
const adminPhoto = (key) => `/api/admin/food-network?photo=${encodeURIComponent(key)}`;
const audit = (user, action, id, detail = null) => withMemberAccess(user.id, (query) => logAdminAccess(query, user.id, null, action, 'food_network', id, detail), 'admin');

async function notes(column, id) {
  return q(`SELECT id, author_user_id, note_type, body, created_at FROM supplier_review_notes WHERE ${column} = $1 ORDER BY created_at DESC`, [id]);
}
const addNote = (user, { applicationId = null, supplierId = null, type = 'note', body }) => q(
  'INSERT INTO supplier_review_notes (application_id, supplier_id, author_user_id, note_type, body) VALUES ($1, $2, $3, $4, $5)',
  [applicationId, supplierId, user.email || user.id, type, String(body).slice(0, 4000)],
);

async function uniqueSlug(base, excludeId = null) {
  const root = slugify(base);
  for (let n = 1; n < 50; n += 1) {
    const candidate = n === 1 ? root : `${root}-${n}`;
    const [taken] = await q('SELECT 1 FROM food_suppliers WHERE slug = $1 AND ($2::uuid IS NULL OR id <> $2::uuid)', [candidate, excludeId]);
    if (!taken) return candidate;
  }
  return `${root}-${crypto.randomUUID().slice(0, 6)}`;
}

function supplierFields(input) {
  const number = (value) => (value === '' || value === null || value === undefined || !Number.isFinite(Number(value)) ? null : Number(value));
  const bool = (value) => (value === true ? true : value === false ? false : null);
  return {
    business_name: text(input.businessName, 120),
    categories: cleanCategories(input.categories || []),
    summary: optionalText(input.summary, 300),
    about: optionalText(input.about, 4000),
    address_line: optionalText(input.addressLine, 300),
    town: optionalText(input.town, 120),
    region: optionalText(input.region, 120),
    postal_code: optionalText(input.postalCode, 12)?.toUpperCase() || null,
    country_code: /^[A-Z]{2}$/.test(input.countryCode || '') ? input.countryCode : 'GB',
    latitude: number(input.latitude),
    longitude: number(input.longitude),
    location_verified: input.locationVerified === true,
    phone: optionalText(input.phone, 40),
    email: optionalText(input.email, 254),
    website: safeUrl(input.website),
    social_links: JSON.stringify(Object.fromEntries(['instagram', 'facebook', 'tiktok', 'x', 'other'].map((key) => [key, safeUrl(input.socialLinks?.[key])]).filter(([, value]) => value))),
    opening_hours: optionalText(input.openingHours, 1000),
    products: cleanProducts(input.products),
    seasonal_availability: optionalText(input.seasonalAvailability, 1000),
    practices: JSON.stringify(cleanPractices(input.practices)),
    production_methods: optionalText(input.productionMethods, 3000),
    animal_feed: optionalText(input.animalFeed, 2000),
    soil_management: optionalText(input.soilManagement, 2000),
    animal_welfare: optionalText(input.animalWelfare, 2000),
    ingredient_transparency: optionalText(input.ingredientTransparency, 2000),
    accreditations: JSON.stringify(cleanAccreditations(input.accreditations)),
    local_delivery: bool(input.localDelivery),
    online_ordering: bool(input.onlineOrdering),
    accessibility_info: optionalText(input.accessibilityInfo, 1000),
  };
}

async function saveSupplier(user, body) {
  const fields = supplierFields(body.supplier || {});
  if (fields.business_name.length < 2) return fail('Please enter the business name.');
  if (!fields.categories.length) return fail('Please choose at least one category.');
  if ((fields.latitude === null) !== (fields.longitude === null)) return fail('Please give both latitude and longitude, or neither.');
  let geocoded = null;
  if (fields.latitude === null && fields.postal_code) {
    geocoded = await geocodeUk(fields.postal_code).catch(() => null);
    if (geocoded) { fields.latitude = geocoded.lat; fields.longitude = geocoded.lng; fields.location_verified = false; }
  }
  const columns = Object.keys(fields);
  const values = Object.values(fields);
  const jsonColumns = new Set(['social_links', 'practices', 'accreditations']);
  const cast = (column, index) => `$${index + 1}${jsonColumns.has(column) ? '::jsonb' : ''}`;
  let id = body.id;
  if (id) {
    if (!isId(id)) return fail('Supplier not found.', 404);
    const [current] = await q('SELECT status FROM food_suppliers WHERE id = $1', [id]);
    if (!current) return fail('Supplier not found.', 404);
    if (current.status === 'published' && fields.latitude === null) return fail('A published listing needs a map location. Unpublish it first or add a location.');
    const sets = columns.map((column, index) => `${column} = ${cast(column, index)}`).join(', ');
    await q(`UPDATE food_suppliers SET ${sets}, updated_at = NOW() WHERE id = $${columns.length + 1}`, [...values, id]);
    await audit(user, 'food_network_edit_supplier', id);
  } else {
    const slug = await uniqueSlug(`${fields.business_name} ${fields.town || ''}`);
    const applicationId = isId(body.applicationId) ? body.applicationId : null;
    const [row] = await q(`
      INSERT INTO food_suppliers (${columns.join(', ')}, slug, created_by, application_id)
      VALUES (${columns.map(cast).join(', ')}, $${columns.length + 1}, $${columns.length + 2}, $${columns.length + 3}) RETURNING id
    `, [...values, slug, user.email || user.id, applicationId]);
    id = row.id;
    if (applicationId) {
      // Carry over the applicant's photos and link the records.
      await q(`
        UPDATE food_suppliers s SET photo_keys = a.photo_keys FROM supplier_applications a WHERE s.id = $1 AND a.id = $2
      `, [id, applicationId]);
      await q('UPDATE supplier_applications SET supplier_id = $1, updated_at = NOW() WHERE id = $2', [id, applicationId]);
      await addNote(user, { applicationId, type: 'status_change', body: 'Draft supplier listing created from this application.' });
    }
    await audit(user, 'food_network_create_supplier', id);
  }
  return ok({ ok: true, id, geocoded: Boolean(geocoded) });
}

async function supplierStatus(user, body) {
  if (!isId(body.id) || !supplierStatusKeys.includes(body.status)) return fail('Unknown supplier or status.');
  const [row] = await q('SELECT latitude, business_name FROM food_suppliers WHERE id = $1', [body.id]);
  if (!row) return fail('Supplier not found.', 404);
  if (body.status === 'published' && row.latitude === null) return fail('Add a map location before publishing.');
  await q(`
    UPDATE food_suppliers SET status = $2, updated_at = NOW(),
      last_reviewed_at = CASE WHEN $2 = 'published' THEN NOW() ELSE last_reviewed_at END,
      last_reviewed_by = CASE WHEN $2 = 'published' THEN $3 ELSE last_reviewed_by END
    WHERE id = $1
  `, [body.id, body.status, user.email || user.id]);
  await addNote(user, { supplierId: body.id, type: 'status_change', body: `Status changed to ${body.status}.${body.note ? ` ${text(body.note, 1000)}` : ''}` });
  await audit(user, 'food_network_supplier_status', body.id, body.status);
  return ok({ ok: true });
}

async function uploadPhoto(user, request, url) {
  const id = url.searchParams.get('supplier');
  const kind = url.searchParams.get('kind') === 'logo' ? 'logo' : 'photo';
  if (!isId(id)) return fail('Supplier not found.', 404);
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_PHOTO_BYTES) return fail('Please choose an image under 4 MB.', 413);
  if (!imageType(bytes)) return fail('Please choose a JPG, PNG or WebP image.', 415);
  const key = `suppliers/${crypto.randomUUID()}`;
  await photoStore().set(key, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length));
  const rows = kind === 'logo'
    ? await q('UPDATE food_suppliers SET logo_key = $2, updated_at = NOW() WHERE id = $1 RETURNING id', [id, key])
    : await q('UPDATE food_suppliers SET photo_keys = array_append(photo_keys, $2), updated_at = NOW() WHERE id = $1 AND cardinality(photo_keys) < 12 RETURNING id', [id, key]);
  if (!rows.length) { await photoStore().delete(key); return fail('Supplier not found, or it already has 12 photos.'); }
  await audit(user, 'food_network_upload_photo', id, kind);
  return ok({ ok: true, key });
}

export default async function adminFoodNetwork(request) {
  const user = await getUser();
  if (!user) return fail('Please log in to continue.', 401);
  if (!(await authoriseAdmin(user))) return fail((user.roles || []).includes('admin') ? notAllowlistedMessage : 'You do not have access to the Local Food Network management area.', 403);
  const url = new URL(request.url);

  if (request.method === 'GET') {
    const photo = url.searchParams.get('photo');
    if (photo) {
      if (!/^(suppliers|applications)\/[0-9a-f-]{36}$/.test(photo)) return new Response(null, { status: 404 });
      const data = await photoStore().get(photo, { type: 'arrayBuffer' });
      if (!data) return new Response(null, { status: 404 });
      return new Response(data, { headers: { ...noStore, 'Content-Type': imageType(new Uint8Array(data)) || 'application/octet-stream', 'X-Content-Type-Options': 'nosniff' } });
    }
    const applicationId = url.searchParams.get('application');
    if (applicationId) {
      if (!isId(applicationId)) return fail('Application not found.', 404);
      const [application] = await q('SELECT * FROM supplier_applications WHERE id = $1', [applicationId]);
      if (!application) return fail('Application not found.', 404);
      await audit(user, 'food_network_view_application', applicationId);
      return ok({ application: { ...application, photos: application.photo_keys.map(adminPhoto) }, notes: await notes('application_id', applicationId) });
    }
    const supplierId = url.searchParams.get('supplier');
    if (supplierId) {
      if (!isId(supplierId)) return fail('Supplier not found.', 404);
      const [supplier] = await q('SELECT * FROM food_suppliers WHERE id = $1', [supplierId]);
      if (!supplier) return fail('Supplier not found.', 404);
      return ok({ supplier: { ...supplier, photos: supplier.photo_keys.map((key) => ({ key, url: adminPhoto(key) })), logo: supplier.logo_key ? adminPhoto(supplier.logo_key) : null }, notes: await notes('supplier_id', supplierId) });
    }
    // Applications are paged (open ones first) so none are silently cut off.
    const openOnly = url.searchParams.get('status') === 'open';
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const size = 50;
    const [applications, suppliers, criteria, [appCounts]] = await Promise.all([
      q(`SELECT id, kind, status, business_name, categories, location, postal_code, submitted_at, updated_at, supplier_id, COUNT(*) OVER () AS total_rows
         FROM supplier_applications WHERE NOT $1 OR status IN ('submitted', 'under_review', 'info_requested')
         ORDER BY (status IN ('submitted', 'under_review', 'info_requested')) DESC, submitted_at DESC LIMIT $2 OFFSET $3`, [openOnly, size, (page - 1) * size]),
      q(`SELECT id, slug, business_name, categories, town, postal_code, status, latitude IS NOT NULL AS has_location, location_verified,
           last_reviewed_at, updated_at, COUNT(*) OVER () AS total_rows FROM food_suppliers ORDER BY business_name LIMIT 1000`),
      loadCriteria(),
      q("SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status IN ('submitted', 'under_review', 'info_requested'))::int AS open FROM supplier_applications"),
    ]);
    const total = applications[0] ? Number(applications[0].total_rows) : 0;
    return ok({
      applications: applications.map(({ total_rows: _ignored, ...row }) => row),
      applicationPages: { total, page, pages: Math.max(1, Math.ceil(total / size)), counts: appCounts },
      suppliers: suppliers.map(({ total_rows: _ignored, ...row }) => row),
      supplierTotal: suppliers[0] ? Number(suppliers[0].total_rows) : 0,
      criteria,
    });
  }

  verifyRequestOrigin(request);
  if (request.method === 'PUT') return uploadPhoto(user, request, url);
  if (request.method !== 'POST') return fail('Method not allowed.', 405);
  const body = await request.json().catch(() => ({}));

  switch (body.action) {
    case 'application_status': {
      if (!isId(body.id) || !appStatusKeys.includes(body.status)) return fail('Unknown application or status.');
      const rows = await q('UPDATE supplier_applications SET status = $2, updated_at = NOW() WHERE id = $1 RETURNING id', [body.id, body.status]);
      if (!rows.length) return fail('Application not found.', 404);
      await addNote(user, { applicationId: body.id, type: body.status === 'info_requested' ? 'info_request' : 'status_change', body: `Status changed to ${body.status}.${body.note ? ` ${text(body.note, 3000)}` : ''}` });
      await audit(user, 'food_network_application_status', body.id, body.status);
      return ok({ ok: true });
    }
    case 'note': {
      const noteBody = text(body.body, 4000);
      if (!noteBody) return fail('Please write a note.');
      const type = ['note', 'contact', 'info_request'].includes(body.noteType) ? body.noteType : 'note';
      if (body.applicationId && isId(body.applicationId)) await addNote(user, { applicationId: body.applicationId, type, body: noteBody });
      else if (body.supplierId && isId(body.supplierId)) await addNote(user, { supplierId: body.supplierId, type, body: noteBody });
      else return fail('Unknown record.');
      return ok({ ok: true });
    }
    case 'save_supplier': return saveSupplier(user, body);
    case 'supplier_status': return supplierStatus(user, body);
    case 'mark_reviewed': {
      if (!isId(body.id)) return fail('Supplier not found.', 404);
      await q('UPDATE food_suppliers SET last_reviewed_at = NOW(), last_reviewed_by = $2 WHERE id = $1', [body.id, user.email || user.id]);
      await addNote(user, { supplierId: body.id, type: 'status_change', body: 'Listing reviewed and confirmed as up to date.' });
      return ok({ ok: true });
    }
    case 'remove_photo': {
      if (!isId(body.id) || typeof body.key !== 'string') return fail('Photo not found.', 404);
      await q('UPDATE food_suppliers SET photo_keys = array_remove(photo_keys, $2), logo_key = CASE WHEN logo_key = $2 THEN NULL ELSE logo_key END, updated_at = NOW() WHERE id = $1', [body.id, body.key]);
      return ok({ ok: true });
    }
    case 'geocode': {
      const result = await geocodeUk(text(body.term, 80)).catch(() => null);
      return result ? ok({ ok: true, ...result }) : fail('That postcode or place could not be found.', 404);
    }
    case 'save_criteria': {
      const criteria = (Array.isArray(body.criteria) ? body.criteria : []).map((item) => text(item, 400)).filter(Boolean).slice(0, 20);
      if (!criteria.length) return fail('Please keep at least one criterion.');
      await q(`
        INSERT INTO food_network_settings (key, value, updated_by, updated_at) VALUES ('acceptance_criteria', $1::jsonb, $2, NOW())
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = NOW()
      `, [JSON.stringify(criteria), user.email || user.id]);
      await audit(user, 'food_network_save_criteria', null);
      return ok({ ok: true });
    }
    default: return fail('Unknown action.');
  }
}

export const config = { path: '/api/admin/food-network' };
