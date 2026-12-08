import Link from 'next/link';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import { categoryLabel, practiceLabel, safeUrl } from '../../utils/food-network.mjs';

const Section = ({ title, children }) => (children ? <section className="bc-profile__section"><h2>{title}</h2>{typeof children === 'string' ? <p>{children}</p> : children}</section> : null);
const yesNo = (value) => (value === true ? 'Yes' : value === false ? 'No' : null);

export default function SupplierProfile({ supplier }) {
  const location = [supplier.addressLine, supplier.town, supplier.region, supplier.postalCode].filter(Boolean).join(', ');
  const reviewed = supplier.lastReviewedAt ? new Date(supplier.lastReviewedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const jsonLd = {
    '@context': 'https://schema.org', '@type': 'LocalBusiness', name: supplier.businessName, description: supplier.summary || undefined,
    address: { '@type': 'PostalAddress', streetAddress: supplier.addressLine || undefined, addressLocality: supplier.town || undefined, addressRegion: supplier.region || undefined, postalCode: supplier.postalCode || undefined, addressCountry: supplier.countryCode },
    geo: { '@type': 'GeoCoordinates', latitude: supplier.latitude, longitude: supplier.longitude },
    url: supplier.website || undefined, telephone: supplier.phone || undefined,
  };
  return (
    <Layout>
      <SEO title={`${supplier.businessName}${supplier.town ? `, ${supplier.town}` : ''} | Unboxed Together Local Food Network`} description={supplier.summary || `${supplier.businessName} — ${supplier.categoryLabels.join(', ')} in the Unboxed Together Local Food Network.`} path={`/local-food-network/${supplier.slug}`} jsonLd={jsonLd} />
      <article className="bc-profile site-container">
        <p><Link href="/local-food-network">← Local Food Network</Link></p>
        <header className="bc-profile__header">
          {supplier.logo && <img src={supplier.logo} alt={`${supplier.businessName} logo`} className="bc-profile__logo" />}
          <div>
            <p className="bc-kicker">{supplier.categoryLabels.join(' · ')}</p>
            <h1>{supplier.businessName}</h1>
            {location && <p>{location}</p>}
            {reviewed && <p className="bc-small">Profile last reviewed {reviewed}</p>}
          </div>
        </header>
        {supplier.photos.length > 0 && (
          <ul className="bc-profile__photos">{supplier.photos.map((src, index) => <li key={src}><img src={src} alt={`${supplier.businessName} photo ${index + 1}`} loading={index ? 'lazy' : 'eager'} /></li>)}</ul>
        )}
        <div className="bc-profile__grid">
          <div>
            <Section title="About">{supplier.about || supplier.summary}</Section>
            <Section title="Food available">{supplier.products.length ? <ul className="bc-tags">{supplier.products.map((item) => <li key={item}>{item}</li>)}</ul> : null}</Section>
            <Section title="Seasonal availability">{supplier.seasonalAvailability}</Section>
            <Section title="Farming practices">{supplier.practices.length ? <ul className="bc-tags">{supplier.practices.map((item) => <li key={item.key} className={`is-${item.basis}`}>{practiceLabel[item.key]} <span className="bc-small">({item.basis === 'verified' ? 'verified by Unboxed Together' : 'supplier declared'})</span></li>)}</ul> : null}</Section>
            <Section title="Farming and production methods">{supplier.productionMethods}</Section>
            <Section title="Animal feed">{supplier.animalFeed}</Section>
            <Section title="Soil management">{supplier.soilManagement}</Section>
            <Section title="Animal welfare">{supplier.animalWelfare}</Section>
            <Section title="Ingredient transparency">{supplier.ingredientTransparency}</Section>
            <Section title="Accreditations">{supplier.accreditations.length ? <ul>{supplier.accreditations.map((item) => <li key={item.name}>{item.name}{item.reference ? ` (${item.reference})` : ''} — <strong>{item.basis === 'verified' ? 'independently verified' : 'supplier declared, not yet verified'}</strong></li>)}</ul> : null}</Section>
            <p className="bc-small">Information in the sections above is provided by the supplier unless marked as verified.</p>
          </div>
          <aside className="bc-profile__aside" aria-label="Visit and contact">
            <h2>Visit and contact</h2>
            <dl>
              {supplier.openingHours && <div><dt>Opening hours</dt><dd className="bc-pre">{supplier.openingHours}</dd></div>}
              {location && <div><dt>Address</dt><dd>{location}</dd></div>}
              {supplier.phone && <div><dt>Telephone</dt><dd><a href={`tel:${supplier.phone.replace(/\s+/g, '')}`}>{supplier.phone}</a></dd></div>}
              {supplier.email && <div><dt>Email</dt><dd><a href={`mailto:${supplier.email}`}>{supplier.email}</a></dd></div>}
              {supplier.website && <div><dt>Website</dt><dd><a href={supplier.website} target="_blank" rel="noopener noreferrer nofollow">{new URL(supplier.website).hostname}</a></dd></div>}
              {Object.entries(supplier.socialLinks).map(([key, url]) => <div key={key}><dt>{key[0].toUpperCase() + key.slice(1)}</dt><dd><a href={url} target="_blank" rel="noopener noreferrer nofollow">{new URL(url).hostname}</a></dd></div>)}
              {yesNo(supplier.localDelivery) && <div><dt>Local delivery</dt><dd>{yesNo(supplier.localDelivery)}</dd></div>}
              {yesNo(supplier.onlineOrdering) && <div><dt>Online ordering</dt><dd>{yesNo(supplier.onlineOrdering)}</dd></div>}
              {supplier.accessibilityInfo && <div><dt>Accessibility</dt><dd>{supplier.accessibilityInfo}</dd></div>}
            </dl>
            <a className="ut-btn ut-btn--primary" href={`https://www.openstreetmap.org/directions?to=${supplier.latitude}%2C${supplier.longitude}`} target="_blank" rel="noopener noreferrer">Get directions<span className="sr-only"> (opens in a new tab)</span></a>
            <p className="bc-small">Approval means this business meets our published criteria for the directory. It is not a food safety certification and does not guarantee the nutritional quality of every product.</p>
          </aside>
        </div>
      </article>
    </Layout>
  );
}

// Rendered on request so a newly approved or unpublished listing shows (or
// disappears) straight away, without a new deploy.
export async function getServerSideProps({ params, res }) {
  let row = null;
  let publicSupplier = null;
  try {
    const store = await import('../../netlify/functions/_shared/food-network-store.mjs');
    publicSupplier = store.publicSupplier;
    row = await store.loadPublishedSupplier(params.slug);
  } catch (error) {
    console.error('Supplier profile failed', error.message);
  }
  if (!row) return { notFound: true };
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  const supplier = publicSupplier(row, { full: true });
  supplier.categoryLabels = supplier.categories.map((key) => categoryLabel[key]).filter(Boolean);
  supplier.website = safeUrl(supplier.website);
  return { props: { supplier: JSON.parse(JSON.stringify(supplier)) } };
}
