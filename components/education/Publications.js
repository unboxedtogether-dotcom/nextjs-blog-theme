import { useEffect, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { BrandImage } from '../BrandLogo';
import { ensureFreshSession } from '../../utils/session';

export const completeGuide = '30-day-barcode-challenge-complete-guide';
export const foodGuide = 'food-intelligence-beyond-the-label';
export const freeGuide = 'barcode-free-information-guide';
export const labels={free:'Free resource',purchase:'Purchased',complimentary:'Complimentary access',membership:'Included with membership',course:'Course access'};
// Prices always name their currency (e.g. "£4.99 GBP") so visitors outside
// the UK are not left guessing. Stripe Checkout charges in this currency.
export const priceLabel=(amount,currency) => amount ? `${new Intl.NumberFormat('en-GB',{style:'currency',currency}).format(amount/100)} ${String(currency).toUpperCase()}` : 'Free';
export const dateLabel=(date) => date ? new Intl.DateTimeFormat('en-GB',{dateStyle:'medium'}).format(new Date(date)) : '—';

export async function educationRequest(path, body, signal) {
  const send=() => fetch(path,{signal,...(body===undefined?{}:{method:'POST',...(body instanceof FormData || body instanceof Blob ? {body} : {headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})})});
  await ensureFreshSession().catch(() => false);
  let response=await send();
  // An expired session is renewed once and the request retried.
  if (response.status===401 && await ensureFreshSession().catch(() => false)) response=await send();
  const data=await response.json().catch(()=>null);
  if (response.ok && !data) throw new Error('The server returned an unexpected response.');
  if (!response.ok) throw new Error(data?.error || 'This request could not be completed.');
  return data;
}

export function useEducation(path) {
  const [state,setState]=useState({});
  useEffect(() => {
    if (!path) return;
    const controller=new AbortController();
    educationRequest(path,undefined,controller.signal).then((data) => setState({path,data})).catch((error) => {if (error.name!=='AbortError') setState({path,error:error.message});});
    return () => controller.abort();
  },[path]);
  return state.path===path?state:{};
}

export function Cover({product}) {
  if (!product.has_cover && product.slug===foodGuide) {
    return <div className="edu-cover edu-cover-type edu-cover-food" aria-hidden="true"><div><span className="edu-cover-mark"><BrandImage variant="symbol" alt="" sizes="48px" /></span><strong>{product.title}</strong><span>{product.author}</span></div></div>;
  }
  if (product.has_cover || product.slug===freeGuide) return <div className="edu-cover"><Image width={420} height={594} src={product.has_cover?`/api/education/catalogue/${product.slug}/cover`:'/images/barcode-challenge/guide-front-preview.jpg'} alt="" unoptimized={product.has_cover} /></div>;
  return <div className="edu-cover edu-cover-type" aria-hidden="true"><div><span>UNBOXED TOGETHER</span><strong>{product.title}</strong><span>{product.format} {product.edition && `· Ed. ${product.edition}`}</span></div></div>;
}

export function PublicationCard({product}) {
  const access=product.access?.[0];
  return <article className="edu-card"><Link href={`/education/${product.slug}`} className="edu-card-cover" aria-label={`View ${product.title}`}><Cover product={product} /></Link>
    <div className="edu-card-body"><p className="edu-eyebrow">{product.category_name} {product.preview_only ? ' / Preview only' : product.featured && ' / Featured'}</p><h2><Link href={`/education/${product.slug}`}>{product.title}</Link></h2><p>{product.summary}</p><p className="edu-meta">{product.author} · {product.format}{product.edition && ` · ${product.edition}`}</p>
    <div className="edu-card-actions"><strong>{access?labels[access]:priceLabel(product.amount,product.currency)}</strong><Link className="edu-text-link" href={access?'/members/library':`/education/${product.slug}`}>{access?'Open in My Library':'View details'} <span aria-hidden="true">↗</span></Link></div></div>
  </article>;
}
