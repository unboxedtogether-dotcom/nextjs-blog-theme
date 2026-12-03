import Link from 'next/link';
import Layout from '../components/Layout';
import SEO from '../components/SEO';
import { siteConfig } from '../utils/site-config';
import { useAuth } from '../components/auth/AuthProvider';
import JoinOrDashboard from '../components/membership/JoinOrDashboard';

export default function BarcodeChallenge() {
  const { user } = useAuth();
  return (
    <Layout>
      <SEO title={siteConfig.seo.barcodeChallenge.title} description={siteConfig.seo.barcodeChallenge.description} path="/barcode-challenge" />
      <section className="simple-hero">
        <div className="site-container simple-hero__narrow">
          <span className="soon-badge">Coming soon</span>
          <h1>The 30-Day Barcode Challenge</h1>
          <p className="ut-lead">A practical challenge encouraging people to explore everyday ingredients, understand food labels and discover alternatives.</p>
          <p>Discover a practical way to become more aware of everyday ingredients and food choices. The challenge is not open yet — {user ? 'it will appear in your member dashboard when it launches.' : 'join for free and it will appear in your member dashboard when it launches.'}</p>
          <div className="button-row">
            <JoinOrDashboard />
            <Link href="/additives" className="ut-btn ut-btn--secondary">Explore the food database</Link>
          </div>
        </div>
      </section>
    </Layout>
  );
}
