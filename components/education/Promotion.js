import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '../auth/AuthProvider';
import { isQuietPath } from '../../utils/membership-prompt';
import { priceLabel,useEducation } from './Publications';

export function usePromotion() {
  const router=useRouter();
  const {user,loading}=useAuth();
  const path=router.asPath.split(/[?#]/)[0];
  const quiet=isQuietPath(router.pathname) || router.pathname==='/education/[slug]' || /^\/(members|account|checkout|join-us\/)/.test(path);
  const {data}=useEducation(!loading && router.isReady && !quiet?`/api/education/promotion?path=${encodeURIComponent(path)}&viewer=${user?'member':'guest'}`:null);
  return quiet || loading ? null : data?.campaign;
}

function Campaign({campaign}) {
  const key=`unboxed-promotion-${campaign.campaign_id}`;
  const [hidden,setHidden]=useState(() => {try {return localStorage.getItem(key)==='minimised';} catch {return false;}});
  const change=(hidden) => {
    try {if(hidden) localStorage.setItem(key,'minimised'); else localStorage.removeItem(key);} catch {}
    setHidden(hidden);
  };
  return hidden?<div className="edu-promo edu-promo--small"><button type="button" onClick={() => change(false)}>Show featured guide</button></div>:<aside className="edu-promo" aria-label="Featured guide"><div><strong>{campaign.headline}</strong><p>{campaign.promotion_description}</p></div><Link href={`/education/${campaign.slug}`}>{priceLabel(campaign.amount,campaign.currency)} — Buy now</Link><button type="button" onClick={() => change(true)}>Minimise</button></aside>;
}

export default function Promotion({campaign}) {
  return campaign ? <Campaign key={campaign.campaign_id} campaign={campaign} /> : null;
}
