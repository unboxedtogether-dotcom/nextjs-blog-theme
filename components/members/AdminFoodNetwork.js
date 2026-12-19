import { useCallback, useEffect, useState } from 'react';
import BrandLoader from '../BrandLoader';
import { Pager, StatusPill, formatDate, formatDateTime, postJson, readJson } from './AdminUi';
import {
  applicationStatuses, categoryLabel, practiceOptions, productOptions, supplierCategories, supplierStatuses,
} from '../../utils/food-network.mjs';

const API = '/api/admin/food-network';
const appLabel = Object.fromEntries(applicationStatuses);
const supplierLabel = Object.fromEntries(supplierStatuses);
const appTone = { submitted: 'amber', under_review: 'blue', info_requested: 'amber', approved: 'green', declined: 'grey', suspended: 'red', archived: 'grey' };
const supplierTone = { draft: 'amber', published: 'green', unpublished: 'grey', suspended: 'red', archived: 'grey' };
const detailLabels = {
  socialMedia: 'Social media', products: 'Products', otherProducts: 'Other products', productionMethods: 'Production methods', animalFeed: 'Animal feed',
  soilManagement: 'Soil management', sourcing: 'Sourcing', accreditations: 'Accreditations', reasons: 'Reasons for joining', reason: 'Why they recommend them', comments: 'Comments',
};

function Notes({ notes, onAdd }) {
  const [body, setBody] = useState('');
  const [type, setType] = useState('note');
  return (
    <div className="bc-admin-notes">
      <h3>Internal review notes <small>(never public)</small></h3>
      <form onSubmit={async (event) => { event.preventDefault(); if (body.trim()) { await onAdd(body, type); setBody(''); } }}>
        <label htmlFor="note-type">Type</label>
        <select id="note-type" value={type} onChange={(event) => setType(event.target.value)}><option value="note">Note</option><option value="contact">Contact made</option><option value="info_request">Information requested</option></select>
        <label htmlFor="note-body">Note</label>
        <textarea id="note-body" rows={3} maxLength={4000} value={body} onChange={(event) => setBody(event.target.value)} />
        <button className="member-button secondary" type="submit">Add note</button>
      </form>
      <ul className="admin-messages">{notes.map((note) => <li key={note.id}><div><strong>{note.author_user_id}</strong> · {note.note_type.replace('_', ' ')} · {formatDateTime(note.created_at)}</div><p>{note.body}</p></li>)}</ul>
    </div>
  );
}

function ApplicationDetail({ id, onBack, onCreateSupplier }) {
  const [state, setState] = useState({ loading: true, error: '', data: null, message: '' });
  const [nextStatus, setNextStatus] = useState('');
  const [statusNote, setStatusNote] = useState('');
  const load = useCallback(() => fetch(`${API}?application=${id}`).then((response) => readJson(response, 'Application not found.'))
    .then((data) => { setState((current) => ({ ...current, loading: false, error: '', data })); setNextStatus(data.application.status); })
    .catch((error) => setState({ loading: false, error: error.message, data: null, message: '' })), [id]);
  useEffect(() => { load(); }, [load]);
  const post = async (body, message) => {
    try { await readJson(await postJson(API, body), 'Could not save.'); setState((current) => ({ ...current, message })); load(); } catch (error) { setState((current) => ({ ...current, error: error.message })); }
  };
  if (state.loading) return <BrandLoader label="Loading application…" />;
  if (!state.data) return <p className="onboarding-error" role="alert">{state.error}</p>;
  const { application: app, notes } = state.data;
  const details = Object.entries(app.details || {}).filter(([, value]) => (Array.isArray(value) ? value.length : value));
  return (
    <section className="profile-panel">
      <button className="text-button" type="button" onClick={onBack}>← All applications and nominations</button>
      <h2>{app.business_name} <StatusPill tone={appTone[app.status]}>{appLabel[app.status]}</StatusPill></h2>
      <p className="dashboard-note">{app.kind === 'nomination' ? 'Community nomination' : 'Supplier application'} · submitted {formatDateTime(app.submitted_at)}{app.publish_permission ? ' · publication permission given' : ''}</p>
      {state.error && <p className="onboarding-error" role="alert">{state.error}</p>}
      {state.message && <p className="bc-success" role="status">{state.message}</p>}
      <dl className="submission-meta">
        <div><dt>Categories</dt><dd>{app.categories.map((key) => categoryLabel[key]).join(', ') || '—'}</dd></div>
        <div><dt>Location</dt><dd>{[app.location, app.postal_code].filter(Boolean).join(' · ') || '—'}</dd></div>
        {app.contact_name && <div><dt>Contact</dt><dd>{app.contact_name}</dd></div>}
        {app.contact_email && <div><dt>Email</dt><dd><a href={`mailto:${app.contact_email}`}>{app.contact_email}</a></dd></div>}
        {app.contact_phone && <div><dt>Phone</dt><dd>{app.contact_phone}</dd></div>}
        {app.website && <div><dt>Website / contact</dt><dd>{app.website}</dd></div>}
        {details.map(([key, value]) => <div key={key}><dt>{detailLabels[key] || key}</dt><dd className="bc-pre">{Array.isArray(value) ? value.join(', ') : value}</dd></div>)}
      </dl>
      {app.photos.length > 0 && <ul className="bc-admin-photos">{app.photos.map((src) => <li key={src}><img src={src} alt="Photo supplied with the application" /></li>)}</ul>}
      <div className="bc-admin-actions">
        <label htmlFor="app-status">Status</label>
        <select id="app-status" value={nextStatus} onChange={(event) => setNextStatus(event.target.value)}>{applicationStatuses.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
        <label htmlFor="app-status-note">Reason or message (kept in the internal notes)</label>
        <textarea id="app-status-note" rows={2} value={statusNote} onChange={(event) => setStatusNote(event.target.value)} />
        <div className="card-actions">
          <button className="member-button" type="button" disabled={nextStatus === app.status} onClick={() => { post({ action: 'application_status', id, status: nextStatus, note: statusNote }, 'Status updated.'); setStatusNote(''); }}>Update status</button>
          {app.supplier_id ? <button className="member-button secondary" type="button" onClick={() => onCreateSupplier(null, app.supplier_id)}>Open linked listing</button>
            : <button className="member-button secondary" type="button" onClick={() => onCreateSupplier(app)}>Create draft listing from this</button>}
          {app.contact_email && <a className="member-button secondary" href={`mailto:${app.contact_email}?subject=${encodeURIComponent(`Your Unboxed Together Local Food Network application: ${app.business_name}`)}`}>Email the applicant</a>}
        </div>
        <p className="settings-note">Approving an application does not publish anything. Create or open the listing, check the details with the supplier, then publish it.</p>
      </div>
      <Notes notes={notes} onAdd={(body, noteType) => post({ action: 'note', applicationId: id, body, noteType }, 'Note added.')} />
    </section>
  );
}

const blankSupplier = {
  businessName: '', categories: [], summary: '', about: '', addressLine: '', town: '', region: '', postalCode: '', countryCode: 'GB', latitude: '', longitude: '',
  locationVerified: false, phone: '', email: '', website: '', socialLinks: {}, openingHours: '', products: [], seasonalAvailability: '', practices: [],
  productionMethods: '', animalFeed: '', soilManagement: '', animalWelfare: '', ingredientTransparency: '', accreditations: [], localDelivery: null, onlineOrdering: null, accessibilityInfo: '',
};

const fromRow = (row) => ({
  businessName: row.business_name, categories: row.categories, summary: row.summary || '', about: row.about || '', addressLine: row.address_line || '', town: row.town || '',
  region: row.region || '', postalCode: row.postal_code || '', countryCode: row.country_code, latitude: row.latitude ?? '', longitude: row.longitude ?? '', locationVerified: row.location_verified,
  phone: row.phone || '', email: row.email || '', website: row.website || '', socialLinks: row.social_links || {}, openingHours: row.opening_hours || '', products: row.products,
  seasonalAvailability: row.seasonal_availability || '', practices: row.practices || [], productionMethods: row.production_methods || '', animalFeed: row.animal_feed || '',
  soilManagement: row.soil_management || '', animalWelfare: row.animal_welfare || '', ingredientTransparency: row.ingredient_transparency || '', accreditations: row.accreditations || [],
  localDelivery: row.local_delivery, onlineOrdering: row.online_ordering, accessibilityInfo: row.accessibility_info || '',
});

const fromApplication = (app) => ({
  ...blankSupplier, businessName: app.business_name, categories: app.categories, addressLine: app.location || '', postalCode: app.postal_code || '',
  email: app.kind === 'application' ? app.contact_email || '' : '', phone: app.contact_phone || '', website: app.kind === 'application' ? app.website || '' : '',
  products: app.details?.products || [], productionMethods: app.details?.productionMethods || '', animalFeed: app.details?.animalFeed || '', soilManagement: app.details?.soilManagement || '',
  accreditations: app.details?.accreditations ? [{ name: app.details.accreditations, basis: 'declared', reference: '' }] : [],
});

function SupplierEditor({ id: initialId, application, onBack }) {
  const [id, setId] = useState(initialId || null);
  const [form, setForm] = useState(application ? fromApplication(application) : blankSupplier);
  const [meta, setMeta] = useState(null);
  const [state, setState] = useState({ loading: Boolean(initialId), error: '', message: '', busy: false });
  const load = useCallback((supplierId) => fetch(`${API}?supplier=${supplierId}`).then((response) => readJson(response, 'Supplier not found.'))
    .then((data) => { setForm(fromRow(data.supplier)); setMeta(data); setState((current) => ({ ...current, loading: false })); })
    .catch((error) => setState({ loading: false, error: error.message, message: '', busy: false })), []);
  useEffect(() => { if (id) load(id); }, [id, load]);

  const set = (key) => (event) => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value });
  const toggleList = (key, value) => setForm({ ...form, [key]: form[key].includes(value) ? form[key].filter((item) => item !== value) : [...form[key], value] });
  const practiceBasis = (key) => form.practices.find((item) => item.key === key)?.basis || '';
  const setPractice = (key, basis) => setForm({ ...form, practices: [...form.practices.filter((item) => item.key !== key), ...(basis ? [{ key, basis }] : [])] });
  const tri = (value) => (value === true ? 'yes' : value === false ? 'no' : '');
  const fromTri = (value) => (value === 'yes' ? true : value === 'no' ? false : null);

  const save = async (event) => {
    event?.preventDefault();
    setState((current) => ({ ...current, busy: true, error: '', message: '' }));
    try {
      const result = await readJson(await postJson(API, { action: 'save_supplier', id, applicationId: application?.id, supplier: { ...form, latitude: form.latitude === '' ? null : form.latitude, longitude: form.longitude === '' ? null : form.longitude } }), 'Could not save.');
      setId(result.id);
      await load(result.id);
      setState((current) => ({ ...current, busy: false, message: result.geocoded ? 'Saved. The map location was found from the postcode — check it and tick “location verified”.' : 'Saved.' }));
    } catch (error) {
      setState((current) => ({ ...current, busy: false, error: error.message }));
    }
  };
  const act = async (body, message) => {
    try { await readJson(await postJson(API, body), 'Could not update.'); await load(id); setState((current) => ({ ...current, message, error: '' })); } catch (error) { setState((current) => ({ ...current, error: error.message })); }
  };
  const geocode = async () => {
    try {
      const result = await readJson(await postJson(API, { action: 'geocode', term: form.postalCode || form.town }), 'Location not found.');
      setForm({ ...form, latitude: result.lat, longitude: result.lng, locationVerified: false });
      setState((current) => ({ ...current, message: `Found ${result.label}. Save to keep it.`, error: '' }));
    } catch (error) { setState((current) => ({ ...current, error: error.message })); }
  };
  const upload = async (event, kind) => {
    const file = event.target.files?.[0];
    if (!file || !id) return;
    try {
      await readJson(await fetch(`${API}?supplier=${id}&kind=${kind}`, { method: 'PUT', body: file }), 'Upload failed.');
      await load(id);
      setState((current) => ({ ...current, message: 'Photo uploaded.', error: '' }));
    } catch (error) { setState((current) => ({ ...current, error: error.message })); }
    event.target.value = '';
  };

  if (state.loading) return <BrandLoader label="Loading supplier…" />;
  const status = meta?.supplier?.status;
  return (
    <section className="profile-panel">
      <button className="text-button" type="button" onClick={onBack}>← All suppliers</button>
      <h2>{id ? form.businessName : 'New supplier listing'} {status && <StatusPill tone={supplierTone[status]}>{supplierLabel[status]}</StatusPill>}</h2>
      {meta?.supplier && <p className="dashboard-note">Public page: <a href={`/local-food-network/${meta.supplier.slug}`} target="_blank" rel="noopener">/local-food-network/{meta.supplier.slug}</a> (visible only when published) · last reviewed {formatDate(meta.supplier.last_reviewed_at)}</p>}
      {state.error && <p className="onboarding-error" role="alert">{state.error}</p>}
      {state.message && <p className="bc-success" role="status">{state.message}</p>}
      {id && (
        <div className="card-actions bc-admin-actions">
          {status !== 'published' && <button className="member-button" type="button" onClick={() => act({ action: 'supplier_status', id, status: 'published' }, 'Published. It is now visible on the map.')}>Publish</button>}
          {status === 'published' && <button className="member-button secondary" type="button" onClick={() => act({ action: 'supplier_status', id, status: 'unpublished' }, 'Unpublished.')}>Unpublish</button>}
          {status !== 'suspended' && <button className="member-button secondary" type="button" onClick={() => act({ action: 'supplier_status', id, status: 'suspended' }, 'Suspended.')}>Suspend</button>}
          {status !== 'archived' && <button className="member-button secondary" type="button" onClick={() => act({ action: 'supplier_status', id, status: 'archived' }, 'Archived.')}>Archive</button>}
          <button className="member-button secondary" type="button" onClick={() => act({ action: 'mark_reviewed', id }, 'Marked as reviewed today.')}>Mark as reviewed today</button>
        </div>
      )}
      <form className="bc-form bc-admin-form" onSubmit={save}>
        <fieldset><legend>Business</legend>
          <label htmlFor="s-name">Business name *</label><input id="s-name" required value={form.businessName} onChange={set('businessName')} />
          <label htmlFor="s-summary">Short summary (shown on map cards, 300 characters)</label><textarea id="s-summary" rows={2} maxLength={300} value={form.summary} onChange={set('summary')} />
          <label htmlFor="s-about">About the business (in their words)</label><textarea id="s-about" rows={5} maxLength={4000} value={form.about} onChange={set('about')} />
        </fieldset>
        <fieldset><legend>Categories *</legend><div className="bc-check-grid">{supplierCategories.map(([key, label]) => <label key={key} className="check-row"><input type="checkbox" checked={form.categories.includes(key)} onChange={() => toggleList('categories', key)} /><span>{label}</span></label>)}</div></fieldset>
        <fieldset><legend>Location</legend>
          <label htmlFor="s-address">Address line</label><input id="s-address" value={form.addressLine} onChange={set('addressLine')} />
          <div className="bc-search__row">
            <div className="bc-field"><label htmlFor="s-town">Town</label><input id="s-town" value={form.town} onChange={set('town')} /></div>
            <div className="bc-field"><label htmlFor="s-region">County / region</label><input id="s-region" value={form.region} onChange={set('region')} /></div>
            <div className="bc-field"><label htmlFor="s-postcode">Postcode</label><input id="s-postcode" value={form.postalCode} onChange={set('postalCode')} /></div>
            <div className="bc-field"><label htmlFor="s-country">Country code</label><input id="s-country" maxLength={2} value={form.countryCode} onChange={(event) => setForm({ ...form, countryCode: event.target.value.toUpperCase() })} /></div>
          </div>
          <div className="bc-search__row">
            <div className="bc-field"><label htmlFor="s-lat">Latitude</label><input id="s-lat" inputMode="decimal" value={form.latitude} onChange={set('latitude')} /></div>
            <div className="bc-field"><label htmlFor="s-lng">Longitude</label><input id="s-lng" inputMode="decimal" value={form.longitude} onChange={set('longitude')} /></div>
            <div className="bc-field"><span className="bc-field__label">&nbsp;</span><button className="member-button secondary" type="button" onClick={geocode}>Find from postcode</button></div>
          </div>
          <label className="check-row"><input type="checkbox" checked={form.locationVerified} onChange={set('locationVerified')} /><span>Map location checked and verified</span></label>
          {form.latitude !== '' && form.longitude !== '' && <p className="bc-small"><a href={`https://www.openstreetmap.org/?mlat=${form.latitude}&mlon=${form.longitude}#map=15/${form.latitude}/${form.longitude}`} target="_blank" rel="noopener noreferrer">Check this pin on OpenStreetMap</a></p>}
        </fieldset>
        <fieldset><legend>Contact and opening</legend>
          <label htmlFor="s-phone">Telephone</label><input id="s-phone" value={form.phone} onChange={set('phone')} />
          <label htmlFor="s-email">Public email</label><input id="s-email" type="email" value={form.email} onChange={set('email')} />
          <label htmlFor="s-web">Website</label><input id="s-web" value={form.website} onChange={set('website')} />
          {['instagram', 'facebook', 'tiktok', 'x'].map((key) => <div key={key}><label htmlFor={`s-${key}`}>{key[0].toUpperCase() + key.slice(1)} link</label><input id={`s-${key}`} value={form.socialLinks[key] || ''} onChange={(event) => setForm({ ...form, socialLinks: { ...form.socialLinks, [key]: event.target.value } })} /></div>)}
          <label htmlFor="s-hours">Opening hours</label><textarea id="s-hours" rows={3} value={form.openingHours} onChange={set('openingHours')} />
          <div className="bc-search__row">
            <div className="bc-field"><label htmlFor="s-delivery">Local delivery</label><select id="s-delivery" value={tri(form.localDelivery)} onChange={(event) => setForm({ ...form, localDelivery: fromTri(event.target.value) })}><option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option></select></div>
            <div className="bc-field"><label htmlFor="s-online">Online ordering</label><select id="s-online" value={tri(form.onlineOrdering)} onChange={(event) => setForm({ ...form, onlineOrdering: fromTri(event.target.value) })}><option value="">Not stated</option><option value="yes">Yes</option><option value="no">No</option></select></div>
          </div>
          <label htmlFor="s-access">Accessibility information</label><textarea id="s-access" rows={2} value={form.accessibilityInfo} onChange={set('accessibilityInfo')} />
        </fieldset>
        <fieldset><legend>Products</legend>
          <div className="bc-check-grid">{productOptions.map((product) => <label key={product} className="check-row"><input type="checkbox" checked={form.products.includes(product)} onChange={() => toggleList('products', product)} /><span>{product}</span></label>)}</div>
          <label htmlFor="s-season">Seasonal availability</label><textarea id="s-season" rows={2} value={form.seasonalAvailability} onChange={set('seasonalAvailability')} />
        </fieldset>
        <fieldset><legend>Farming practices (shown as filters)</legend>
          <div className="bc-practices">{practiceOptions.map(([key, label]) => (
            <div key={key}><label htmlFor={`p-${key}`}>{label}</label><select id={`p-${key}`} value={practiceBasis(key)} onChange={(event) => setPractice(key, event.target.value)}><option value="">Not listed</option><option value="declared">Supplier declared</option><option value="verified">Verified</option></select></div>
          ))}</div>
        </fieldset>
        <fieldset><legend>Practices in detail</legend>
          <label htmlFor="s-methods">Farming and production methods</label><textarea id="s-methods" rows={3} value={form.productionMethods} onChange={set('productionMethods')} />
          <label htmlFor="s-feed">Animal feed</label><textarea id="s-feed" rows={2} value={form.animalFeed} onChange={set('animalFeed')} />
          <label htmlFor="s-soil">Soil management</label><textarea id="s-soil" rows={2} value={form.soilManagement} onChange={set('soilManagement')} />
          <label htmlFor="s-welfare">Animal welfare</label><textarea id="s-welfare" rows={2} value={form.animalWelfare} onChange={set('animalWelfare')} />
          <label htmlFor="s-ingredients">Ingredient transparency</label><textarea id="s-ingredients" rows={2} value={form.ingredientTransparency} onChange={set('ingredientTransparency')} />
        </fieldset>
        <fieldset><legend>Accreditations</legend>
          {form.accreditations.map((item, index) => (
            <div key={index} className="bc-search__row">
              <div className="bc-field bc-field--grow"><label htmlFor={`a-name-${index}`}>Name</label><input id={`a-name-${index}`} value={item.name} onChange={(event) => setForm({ ...form, accreditations: form.accreditations.map((entry, i) => (i === index ? { ...entry, name: event.target.value } : entry)) })} /></div>
              <div className="bc-field"><label htmlFor={`a-ref-${index}`}>Reference</label><input id={`a-ref-${index}`} value={item.reference || ''} onChange={(event) => setForm({ ...form, accreditations: form.accreditations.map((entry, i) => (i === index ? { ...entry, reference: event.target.value } : entry)) })} /></div>
              <div className="bc-field"><label htmlFor={`a-basis-${index}`}>Basis</label><select id={`a-basis-${index}`} value={item.basis} onChange={(event) => setForm({ ...form, accreditations: form.accreditations.map((entry, i) => (i === index ? { ...entry, basis: event.target.value } : entry)) })}><option value="declared">Supplier declared</option><option value="verified">Independently verified</option></select></div>
              <div className="bc-field"><span className="bc-field__label">&nbsp;</span><button type="button" className="text-button inline danger" onClick={() => setForm({ ...form, accreditations: form.accreditations.filter((_, i) => i !== index) })}>Remove</button></div>
            </div>
          ))}
          <button type="button" className="member-button secondary" onClick={() => setForm({ ...form, accreditations: [...form.accreditations, { name: '', basis: 'declared', reference: '' }] })}>Add accreditation</button>
        </fieldset>
        <button className="member-button" type="submit" disabled={state.busy}>{state.busy ? 'Saving…' : id ? 'Save changes' : 'Create draft listing'}</button>
        <p className="settings-note">Listings are saved as drafts and stay private until you press Publish. A published listing needs a map location.</p>
      </form>
      {id && meta && (
        <div className="bc-admin-media">
          <h3>Photographs and logo</h3>
          <ul className="bc-admin-photos">
            {meta.supplier.logo && <li><img src={meta.supplier.logo} alt="Logo" /><span>Logo</span></li>}
            {meta.supplier.photos.map((photo) => <li key={photo.key}><img src={photo.url} alt="" /><button type="button" className="text-button inline danger" onClick={() => act({ action: 'remove_photo', id, key: photo.key }, 'Photo removed.')}>Remove</button></li>)}
          </ul>
          <label htmlFor="photo-upload">Add a photo (JPG, PNG or WebP, max 4 MB)</label><input id="photo-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => upload(event, 'photo')} />
          <label htmlFor="logo-upload">Replace logo</label><input id="logo-upload" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => upload(event, 'logo')} />
          <p className="settings-note">Only upload images the business owns or has agreed to share.</p>
        </div>
      )}
      {id && meta && <Notes notes={meta.notes} onAdd={(body, noteType) => act({ action: 'note', supplierId: id, body, noteType }, 'Note added.')} />}
    </section>
  );
}

function Criteria({ initial, onSaved }) {
  const [text, setText] = useState(initial.join('\n'));
  const [status, setStatus] = useState('');
  return (
    <section className="profile-panel">
      <h2>Published acceptance criteria</h2>
      <p className="dashboard-note">One criterion per line. Shown publicly on the Local Food Network and the application form.</p>
      <label htmlFor="criteria-text" className="sr-only">Criteria</label>
      <textarea id="criteria-text" rows={10} value={text} onChange={(event) => setText(event.target.value)} />
      <button className="member-button" type="button" onClick={async () => {
        try { await readJson(await postJson(API, { action: 'save_criteria', criteria: text.split('\n') }), 'Could not save.'); setStatus('Saved.'); onSaved(); } catch (error) { setStatus(error.message); }
      }}>Save criteria</button>
      <p role="status">{status}</p>
    </section>
  );
}

export default function AdminFoodNetwork({ initialStatus = 'open' }) {
  const [view, setView] = useState({ tab: 'applications', application: null, supplier: null, fromApplication: null, filter: initialStatus === 'all' ? 'all' : 'open', page: 1 });
  const [state, setState] = useState({ loading: true, error: '', data: null });
  const query = `status=${view.filter}&page=${view.page}`;
  const load = useCallback(() => fetch(`${API}?${query}`).then((response) => readJson(response, 'The Local Food Network could not be loaded.'))
    .then((data) => setState({ loading: false, error: '', data })).catch((error) => setState({ loading: false, error: error.message, data: null })), [query]);
  useEffect(() => { load(); }, [load]);
  const back = (tab) => { setView((current) => ({ ...current, tab, application: null, supplier: null, fromApplication: null })); load(); };

  if (state.loading) return <BrandLoader label="Loading the Local Food Network…" />;
  if (state.error) return <p className="onboarding-error" role="alert">{state.error}</p>;
  const { applications, suppliers, criteria, applicationPages, supplierTotal } = state.data;
  const counts = applicationPages?.counts || { open: 0, total: applications.length };
  const shown = applications;

  const tabs = (
    <nav className="dashboard-nav admin-nav" aria-label="Local Food Network sections">
      {[['applications', `Applications & nominations (${counts.open} open)`], ['suppliers', `Suppliers (${supplierTotal ?? suppliers.length})`], ['criteria', 'Acceptance criteria']].map(([key, label]) => (
        <button key={key} type="button" className={view.tab === key ? 'is-active' : ''} aria-current={view.tab === key ? 'page' : undefined} onClick={() => back(key)}>{label}</button>
      ))}
    </nav>
  );

  if (view.application) return <>{tabs}<ApplicationDetail id={view.application} onBack={() => back('applications')} onCreateSupplier={(app, supplierId) => setView({ ...view, tab: 'suppliers', application: null, supplier: supplierId || 'new', fromApplication: app })} /></>;
  if (view.supplier) return <>{tabs}<SupplierEditor id={view.supplier === 'new' ? null : view.supplier} application={view.fromApplication} onBack={() => back('suppliers')} /></>;

  return (
    <>
      <section className="profile-panel">
        <h2>Local Food Network management</h2>
        <p className="dashboard-note">Only published listings are public. Applications, nominations, contact details and review notes are only visible here.</p>
      </section>
      {tabs}
      {view.tab === 'applications' && (
        <section className="profile-panel">
          <div className="card-actions">
            <button type="button" className={`member-button ${view.filter === 'open' ? '' : 'secondary'}`} onClick={() => setView({ ...view, filter: 'open', page: 1 })}>Needs review ({counts.open})</button>
            <button type="button" className={`member-button ${view.filter === 'all' ? '' : 'secondary'}`} onClick={() => setView({ ...view, filter: 'all', page: 1 })}>All ({counts.total})</button>
          </div>
          {!shown.length ? <p className="admin-empty-state">{view.filter === 'open' ? 'No applications or nominations are waiting for review.' : 'No applications or nominations yet.'}</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Business</th><th>Type</th><th>Categories</th><th>Location</th><th>Submitted</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{shown.map((item) => (
                  <tr key={item.id}>
                    <td>{item.business_name}</td><td>{item.kind === 'nomination' ? 'Nomination' : 'Application'}</td>
                    <td>{item.categories.map((key) => categoryLabel[key]).join(', ')}</td><td>{item.location || item.postal_code || '—'}</td>
                    <td>{formatDate(item.submitted_at)}</td><td><StatusPill tone={appTone[item.status]}>{appLabel[item.status]}</StatusPill></td>
                    <td><button className="text-button inline" type="button" onClick={() => setView({ ...view, application: item.id })}>Review</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {applicationPages && <Pager page={applicationPages.page} pages={applicationPages.pages} total={applicationPages.total} noun="applications" onPage={(page) => setView({ ...view, page })} />}
        </section>
      )}
      {view.tab === 'suppliers' && (
        <section className="profile-panel">
          <button className="member-button" type="button" onClick={() => setView({ ...view, supplier: 'new', fromApplication: null })}>Add a supplier manually</button>
          {!suppliers.length ? <p>No suppliers yet.</p> : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead><tr><th>Business</th><th>Categories</th><th>Town</th><th>Map</th><th>Last reviewed</th><th>Status</th><th><span className="sr-only">Actions</span></th></tr></thead>
                <tbody>{suppliers.map((item) => (
                  <tr key={item.id}>
                    <td>{item.business_name}</td><td>{item.categories.map((key) => categoryLabel[key]).join(', ')}</td><td>{item.town || item.postal_code || '—'}</td>
                    <td>{item.has_location ? (item.location_verified ? 'Verified' : 'Set, not verified') : 'Missing'}</td>
                    <td>{formatDate(item.last_reviewed_at)}</td><td><StatusPill tone={supplierTone[item.status]}>{supplierLabel[item.status]}</StatusPill></td>
                    <td><button className="text-button inline" type="button" onClick={() => setView({ ...view, supplier: item.id })}>Edit</button></td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {view.tab === 'criteria' && <Criteria initial={criteria.criteria} onSaved={load} />}
    </>
  );
}
