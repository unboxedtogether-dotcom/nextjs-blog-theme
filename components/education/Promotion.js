import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { useAuth } from '../auth/auth-context';
import { isQuietPath } from '../../utils/membership-prompt';
import { PROMO_SLOT_KEY } from '../../utils/first-paint.mjs';
import { priceLabel,useEducation } from './Publications';

// Remembers the size of the slot, so the next page holds the right space from
// its first paint (see utils/first-paint.mjs).
const rememberSlot=(size) => {
  document.documentElement.setAttribute('data-promo',size);
  try {localStorage.setItem(PROMO_SLOT_KEY,size);} catch {}
};

export function usePromotion() {
  const router=useRouter();
  const {user,loading}=useAuth();
  const path=router.asPath.split(/[?#]/)[0];
  const quiet=isQuietPath(router.pathname) || router.pathname==='/education/[slug]' || /^\/(members|account|checkout|join-us\/)/.test(path);
  const {data,error}=useEducation(!loading && router.isReady && !quiet?`/api/education/promotion?path=${encodeURIComponent(path)}&viewer=${user?'member':'guest'}`:null);
  const settled=!loading && Boolean(data || error);
  const empty=!quiet && settled && !data?.campaign;
  useEffect(() => {if (empty) rememberSlot('none');},[empty]);
  return {campaign:quiet || loading ? null : data?.campaign,pending:!quiet && !settled};
}

function Campaign({campaign}) {
  const key=`unboxed-promotion-${campaign.campaign_id}`;
  const [hidden,setHidden]=useState(() => {try {return localStorage.getItem(key)==='minimised';} catch {return false;}});
  const change=(hidden) => {
    try {if(hidden) localStorage.setItem(key,'minimised'); else localStorage.removeItem(key);} catch {}
    setHidden(hidden);
  };
  useEffect(() => rememberSlot(hidden?'small':'full'),[hidden]);
  return hidden?<div className="edu-promo edu-promo--small"><button type="button" onClick={() => change(false)}>Show featured guide</button></div>:<aside className="edu-promo" aria-label="Featured guide"><div><strong>{campaign.headline}</strong><p>{campaign.promotion_description}</p></div><Link href={`/education/${campaign.slug}`}>{priceLabel(campaign.amount,campaign.currency)} — Buy now</Link><button type="button" onClick={() => change(true)}>Minimise</button></aside>;
}

export default function Promotion({campaign,pending}) {
  if (pending) return <div className="edu-promo-space" aria-hidden="true" />;
  return campaign ? <Campaign key={campaign.campaign_id} campaign={campaign} /> : null;
}
