import { useEffect, useState } from 'react';
import Link from 'next/link';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import SupplierSearch from '../../components/foodnetwork/SupplierSearch';
import { Icon } from '../../components/barcode/Ui';
import { siteConfig } from '../../utils/site-config';

export default function LocalFoodNetwork() {
  const [criteria, setCriteria] = useState(null);
  useEffect(() => {
    fetch('/api/food-network/criteria').then((response) => (response.ok ? response.json() : null)).then((data) => setCriteria(data?.criteria || [])).catch(() => setCriteria([]));
  }, []);
  return (
    <Layout>
      <SEO title={siteConfig.seo.foodNetwork.title} description={siteConfig.seo.foodNetwork.description} path="/local-food-network" image="/images/barcode-challenge/share-card.jpg" />
      <div className="bc-page">
        <section className="bc-hero is-network" aria-labelledby="network-title">
          <div className="site-container">
            <p className="bc-kicker">The Unboxed Together Local Food Network</p>
            <h1 id="network-title">Find your food. Know its source. Support your community.</h1>
            <p className="bc-hero__text">Search farms, farm shops, butchers, bakeries, dairies, growers and markets that have been reviewed and approved for inclusion by Unboxed Together. Starting in the UK.</p>
            <div className="button-row">
              <Link className="ut-btn ut-btn--primary bc-btn-amber" href="/local-food-network/apply">Become an Unboxed Together food supplier</Link>
              <Link className="ut-btn ut-btn--secondary" href="/local-food-network/recommend">Recommend a local food supplier</Link>
            </div>
          </div>
        </section>
        <div className="site-container bc-network">
          <SupplierSearch headingLevel={2} />
          <section className="bc-section" aria-labelledby="criteria">
            <h2 id="criteria">How suppliers are approved</h2>
            <p>Every listing is reviewed by Lee or Trisha before it appears. Our published criteria:</p>
            {criteria === null ? <p role="status">Loading…</p> : <ol className="bc-criteria">{criteria.map((item) => <li key={item}>{item}</li>)}</ol>}
            <div className="bc-two">
              <div className="bc-callout is-soft">
                <h3><Icon name="check" size={20} /> Verified or declared?</h3>
                <p><strong>Verified</strong> means Unboxed Together has seen evidence (for example a current organic certificate). <strong>Supplier declared</strong> means the business has told us, in their own words. Both are labelled on every profile.</p>
              </div>
              <div className="bc-callout is-soft">
                <h3><Icon name="leaf" size={20} /> What approval means</h3>
                <p>Approval means inclusion in our directory based on the criteria above. It is not a food safety certification, and it does not guarantee the nutritional quality of every product. Food hygiene ratings are published by the <a href="https://ratings.food.gov.uk/" target="_blank" rel="noopener noreferrer">Food Standards Agency<span className="sr-only"> (opens in a new tab)</span></a>.</p>
              </div>
            </div>
            <p><Link href="/barcode-challenge">Learn what to ask your farmer in the free 30-Day Barcode Challenge →</Link></p>
          </section>
        </div>
      </div>
    </Layout>
  );
}
