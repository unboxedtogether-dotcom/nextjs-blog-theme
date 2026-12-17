import Head from 'next/head';
import { siteConfig } from '../utils/site-config';

// `image` is a site path for social previews; `noindex` keeps private pages out of search results.
// Pages without their own image share the January 2027 Barcode Challenge card.
const defaultImage = '/images/barcode-challenge/share-card.jpg';
export default function SEO({ title, description, path = '', image = null, noindex = false, jsonLd = null }) {
  const imageUrl = `https://${siteConfig.domain}${image || defaultImage}`;
  return (
    <Head>
      <title>{title}</title>
      <meta name="description" content={description} />
      <meta property="og:title" content={title} />
      <meta property="og:description" content={description} />
      <meta property="og:type" content="website" />
      <meta property="og:site_name" content={siteConfig.siteName} />
      <meta property="og:url" content={`https://${siteConfig.domain}${path}`} />
      {imageUrl && <meta property="og:image" content={imageUrl} />}
      <meta name="twitter:card" content={imageUrl ? 'summary_large_image' : 'summary'} />
      <meta name="twitter:title" content={title} />
      <meta name="twitter:description" content={description} />
      {imageUrl && <meta name="twitter:image" content={imageUrl} />}
      {noindex && <meta name="robots" content="noindex, nofollow" />}
      <link rel="canonical" href={`https://${siteConfig.domain}${path}`} />
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />}
    </Head>
  );
}
