import { useEffect } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import Layout from '../../components/Layout';
import BrandLoader from '../../components/BrandLoader';

// Membership and billing now live in My Account. This address is kept so
// older links, emails and Stripe return URLs still arrive in the right place.
export default function MyMembershipMoved() {
  const router = useRouter();
  useEffect(() => {
    if (!router.isReady) return;
    const search = new URLSearchParams(router.query).toString();
    router.replace(`/members/profile${search ? `?${search}` : ''}#membership`);
  }, [router]);
  return <Layout><Head><title>My Account | Unboxed Together</title><meta name="robots" content="noindex,nofollow" /></Head><div className="member-page"><BrandLoader label="Opening My Account…" /></div></Layout>;
}
