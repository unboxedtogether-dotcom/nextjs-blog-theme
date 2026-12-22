import { useEffect } from 'react';
import { trackObservedOrders } from '../../utils/analytics.mjs';
import Link from 'next/link';
import Head from 'next/head';
import Layout from '../../components/Layout';
import { dateLabel,priceLabel,useEducation } from '../../components/education/Publications';
import { useMemberData } from '../../utils/use-member-data';

const states={pending:'Processing / awaiting payment',paid:'Paid',failed:'Failed',expired:'Expired',refunded:'Refunded',disputed:'Disputed',partially_refunded:'Partially refunded'};

export default function Purchases() {
  const {data,loading,error}=useMemberData('/api/education/purchases');
  const {data:membership}=useEducation(data?'/api/membership/status':null);
  useEffect(() => { if (data?.orders) trackObservedOrders(data.orders); }, [data]);
  return <Layout><Head><title>Payments &amp; receipts | Unboxed Together</title><meta name="robots" content="noindex,nofollow" /></Head><section className="edu-shell edu-content"><Link href="/members/profile#membership" className="edu-text-link">← My Account</Link><p className="edu-eyebrow">My Account / Payments</p><h1>Payments &amp; receipts</h1>
    {error?<p role="alert">{error}</p>:loading?<p role="status">Loading orders…</p>:!data?.orders?.length?<div className="edu-empty"><p>You have no orders yet.</p><Link className="edu-button" href="/education">Browse the Library</Link></div>:<div className="edu-order-list">{data.orders.map((order) => <article className="edu-panel" key={order.id}><p className="edu-eyebrow">{states[order.state]} · {dateLabel(order.created_at)}</p><h2>{order.title}</h2><p>{priceLabel(order.amount,order.currency)}{order.refunded>0 && ` · Refunded ${priceLabel(order.refunded,order.currency)}`}</p><p className="edu-meta">Order reference: {order.id}</p><div className="edu-actions">{order.receipt_url && <a href={order.receipt_url} rel="noreferrer" target="_blank">View Stripe receipt (opens in a new tab)</a>}{['paid','partially_refunded'].includes(order.state) && <Link href="/members/library">Open My Library</Link>}{order.state==='pending' && <Link href={`/education/${order.product}`}>Resume checkout or check access</Link>}</div></article>)}</div>}
    {membership?.invoices?.length>0 && <><h2>Membership payments</h2><div className="edu-order-list">{membership.invoices.map((invoice) => <article className="edu-panel" key={invoice.id}><p className="edu-eyebrow">{invoice.status==='paid'?'Paid':invoice.status} · {dateLabel(invoice.paid_at || invoice.created_at)}</p><h3>{invoice.name}</h3><p>{priceLabel(invoice.amount_paid,invoice.currency)}{invoice.amount_refunded>0 && ` · Refunded ${priceLabel(invoice.amount_refunded,invoice.currency)}`}</p><p className="edu-meta">Invoice {invoice.number || invoice.id}</p><div className="edu-actions">{invoice.hosted_invoice_url && <a href={invoice.hosted_invoice_url} rel="noreferrer" target="_blank">View invoice (opens in a new tab)</a>}<Link href="/members/membership">Manage membership</Link></div></article>)}</div></>}
    <p>Need help with an order? <a href="mailto:support@unboxedtogether.com">Contact support</a> and include your order reference.</p>
  </section></Layout>;
}
