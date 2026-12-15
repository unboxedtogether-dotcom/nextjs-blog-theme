import Link from 'next/link';
import Head from 'next/head';
import Layout from '../../components/Layout';
import { dateLabel,priceLabel } from '../../components/education/Publications';
import { useMemberData } from '../../utils/use-member-data';

const states={pending:'Processing / awaiting payment',paid:'Paid',failed:'Failed',expired:'Expired',refunded:'Refunded',disputed:'Disputed',partially_refunded:'Partially refunded'};

export default function Purchases() {
  const {data,loading,error}=useMemberData('/api/education/purchases');
  return <Layout><Head><title>My Purchases | Unboxed Together</title><meta name="robots" content="noindex,nofollow" /></Head><section className="edu-shell edu-content"><Link href="/members" className="edu-text-link">← My Dashboard</Link><p className="edu-eyebrow">Your account / Order history</p><h1>My Purchases</h1>
    {error?<p role="alert">{error}</p>:loading?<p role="status">Loading orders…</p>:!data?.orders?.length?<div className="edu-empty"><p>You have no orders yet.</p><Link className="edu-button" href="/education">Explore the catalogue</Link></div>:<div className="edu-order-list">{data.orders.map((order) => <article className="edu-panel" key={order.id}><p className="edu-eyebrow">{states[order.state]} · {dateLabel(order.created_at)}</p><h2>{order.title}</h2><p>{priceLabel(order.amount,order.currency)}{order.refunded>0 && ` · Refunded ${priceLabel(order.refunded,order.currency)}`}</p><p className="edu-meta">Order reference: {order.id}</p><div className="edu-actions">{order.receipt_url && <a href={order.receipt_url} rel="noreferrer" target="_blank">View Stripe receipt (opens in a new tab)</a>}{['paid','partially_refunded'].includes(order.state) && <Link href="/members/library">Open My Library</Link>}{order.state==='pending' && <Link href={`/education/${order.product}`}>Resume checkout or check access</Link>}</div></article>)}</div>}
    <p>Need help with an order? <a href="mailto:support@unboxedtogether.com">Contact support</a> and include your order reference.</p>
  </section></Layout>;
}
