import { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { distanceOptions, formatDistance, practiceLabel, practiceOptions, productOptions, supplierCategories } from '../../utils/food-network.mjs';

const SupplierMap = dynamic(() => import('./SupplierMap'), { ssr: false, loading: () => <div className="bc-map is-loading" role="status">Loading map…</div> });

const emptyMessage = 'Help us grow the Unboxed Together Local Food Network. Recommend a local food producer in your area.';

export function SupplierCard({ supplier, selected = false }) {
  return (
    <article className={`bc-supplier-card ${selected ? 'is-selected' : ''}`} id={`supplier-${supplier.slug}`}>
      {supplier.photo ? <img src={supplier.photo} alt="" loading="lazy" className="bc-supplier-card__photo" /> : <div className="bc-supplier-card__photo is-empty" aria-hidden="true" />}
      <div className="bc-supplier-card__body">
        <p className="bc-kicker">{supplier.categoryLabels.join(' · ')}</p>
        <h3><Link href={`/local-food-network/${supplier.slug}`}>{supplier.businessName}</Link></h3>
        <p className="bc-supplier-card__where">{[supplier.town, supplier.region].filter(Boolean).join(', ')}{supplier.distance !== null && supplier.distance !== undefined ? <> · <strong>{formatDistance(supplier.distance)}</strong> <span className="bc-small">(straight line, approximate)</span></> : null}</p>
        {supplier.summary && <p>{supplier.summary}</p>}
        {supplier.products?.length > 0 && <p className="bc-small"><strong>Products:</strong> {supplier.products.join(', ')}</p>}
        {supplier.practices?.length > 0 && (
          <ul className="bc-tags">{supplier.practices.map((item) => <li key={item.key} className={`is-${item.basis}`}>{practiceLabel[item.key]} <span className="bc-small">({item.basis === 'verified' ? 'verified' : 'supplier declared'})</span></li>)}</ul>
        )}
        <p className="bc-supplier-card__links">
          <Link href={`/local-food-network/${supplier.slug}`}>Full profile</Link>
          {supplier.website && <a href={supplier.website} target="_blank" rel="noopener noreferrer nofollow">Website<span className="sr-only"> (opens in a new tab)</span></a>}
          <a href={`https://www.openstreetmap.org/directions?to=${supplier.latitude}%2C${supplier.longitude}`} target="_blank" rel="noopener noreferrer">Directions<span className="sr-only"> (opens in a new tab)</span></a>
        </p>
      </div>
    </article>
  );
}

export default function SupplierSearch({ compact = false, headingLevel = 3 }) {
  const [form, setForm] = useState({ q: '', radius: 25, category: '', product: '', practice: '' });
  const [view, setView] = useState(compact ? 'list' : 'map');
  const [state, setState] = useState({ loading: false, error: '', result: null, searched: false });
  const [selected, setSelected] = useState('');
  const Heading = `h${headingLevel}`;

  const run = useCallback(async (params) => {
    setState((current) => ({ ...current, loading: true, error: '' }));
    try {
      const search = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== '' && value !== null && value !== undefined));
      const response = await fetch(`/api/food-network/search?${search}`);
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || 'Search is unavailable just now.');
      setState({ loading: false, error: '', result: data, searched: Boolean(params.q || params.lat) });
    } catch (error) {
      setState((current) => ({ ...current, loading: false, error: error.message }));
    }
  }, []);

  useEffect(() => { run({}); }, [run]);

  const submit = (event) => {
    event.preventDefault();
    run({ q: form.q.trim(), radius: form.radius, category: form.category, product: form.product, practice: form.practice });
  };
  const useLocation = () => {
    if (!navigator.geolocation) { setState((current) => ({ ...current, error: 'Your browser cannot share a location. Please enter a postcode or town.' })); return; }
    setState((current) => ({ ...current, loading: true, error: '' }));
    navigator.geolocation.getCurrentPosition(
      // Rounded before it leaves the browser; never stored.
      (position) => run({ lat: position.coords.latitude.toFixed(2), lng: position.coords.longitude.toFixed(2), radius: form.radius, category: form.category, product: form.product, practice: form.practice }),
      () => setState((current) => ({ ...current, loading: false, error: 'We could not get your location. Please enter a postcode or town instead.' })),
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };

  const suppliers = state.result?.suppliers || [];
  const none = state.result && !state.loading && suppliers.length === 0;

  return (
    <div className={`bc-search ${compact ? 'is-compact' : ''}`}>
      <form className="bc-search__form" onSubmit={submit} role="search" aria-label="Find local food suppliers">
        <div className="bc-search__row">
          <div className="bc-field bc-field--grow">
            <label htmlFor="supplier-q">Postcode, town or city</label>
            <input id="supplier-q" value={form.q} onChange={(event) => setForm({ ...form, q: event.target.value })} autoComplete="postal-code" placeholder="e.g. LS1 4AP or York" maxLength={80} />
          </div>
          <div className="bc-field">
            <label htmlFor="supplier-radius">Distance</label>
            <select id="supplier-radius" value={form.radius} onChange={(event) => setForm({ ...form, radius: Number(event.target.value) })}>
              {distanceOptions.map((miles) => <option key={miles} value={miles}>Within {miles} miles</option>)}
            </select>
          </div>
        </div>
        <div className="bc-search__row">
          <div className="bc-field">
            <label htmlFor="supplier-category">Supplier type</label>
            <select id="supplier-category" value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })}>
              <option value="">All types</option>
              {supplierCategories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
          <div className="bc-field">
            <label htmlFor="supplier-product">Products</label>
            <select id="supplier-product" value={form.product} onChange={(event) => setForm({ ...form, product: event.target.value })}>
              <option value="">All products</option>
              {productOptions.map((product) => <option key={product}>{product}</option>)}
            </select>
          </div>
          <div className="bc-field">
            <label htmlFor="supplier-practice">Farming practice</label>
            <select id="supplier-practice" value={form.practice} onChange={(event) => setForm({ ...form, practice: event.target.value })}>
              <option value="">Any</option>
              {practiceOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </div>
        </div>
        <div className="button-row">
          <button className="ut-btn ut-btn--primary" type="submit" disabled={state.loading}>{state.loading ? 'Searching…' : 'Search'}</button>
          <button className="ut-btn ut-btn--secondary" type="button" onClick={useLocation} disabled={state.loading}>Use my location</button>
        </div>
        <p className="bc-small">Your location is only used for this search, rounded to about 1 km, and never stored. Postcode lookups use the free postcodes.io service.</p>
      </form>

      {state.error && <p className="onboarding-error" role="alert">{state.error}</p>}

      <div className="bc-search__results">
        <div className="bc-search__bar">
          <Heading className="bc-search__count" aria-live="polite">
            {state.loading ? 'Searching…' : state.result ? `${suppliers.length} approved ${suppliers.length === 1 ? 'supplier' : 'suppliers'}${state.result.origin ? ` within ${state.result.radius} miles of ${state.result.origin.label}` : ''}` : ''}
          </Heading>
          {!compact && (
            <div className="bc-toggle" role="group" aria-label="Results view">
              <button type="button" aria-pressed={view === 'map'} onClick={() => setView('map')}>Map</button>
              <button type="button" aria-pressed={view === 'list'} onClick={() => setView('list')}>List</button>
            </div>
          )}
        </div>
        {none && (
          <div className="bc-empty">
            <p>{emptyMessage}</p>
            <div className="button-row">
              <Link className="ut-btn ut-btn--primary" href="/local-food-network/recommend">Recommend a local food supplier</Link>
              <Link className="ut-btn ut-btn--secondary" href="/local-food-network/apply">Become a supplier</Link>
            </div>
          </div>
        )}
        {!none && view === 'map' && !compact && state.result && <SupplierMap suppliers={suppliers} origin={state.result.origin} radius={state.result.radius} onSelect={setSelected} />}
        {!none && (view === 'list' || compact || selected) && (
          <div className="bc-supplier-list">
            {(view === 'map' && selected ? suppliers.filter((item) => item.slug === selected) : suppliers).slice(0, compact ? 4 : 200).map((supplier) => <SupplierCard key={supplier.slug} supplier={supplier} selected={supplier.slug === selected} />)}
          </div>
        )}
        {compact && suppliers.length > 0 && <p><Link href="/local-food-network">See all suppliers on the map →</Link></p>}
      </div>
      <p className="bc-small bc-disclaimer">Inclusion means a supplier meets our <Link href="/local-food-network#criteria">published criteria</Link>. It is not a food safety certification and does not guarantee the nutritional quality of every product.</p>
    </div>
  );
}
