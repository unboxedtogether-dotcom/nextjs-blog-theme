import { useState } from 'react';
import Link from 'next/link';
import Layout from '../../components/Layout';
import SEO from '../../components/SEO';
import { PublicationCard,priceLabel,useEducation } from '../../components/education/Publications';
import { useAuth } from '../../components/auth/auth-context';

export default function Education() {
  const [category,setCategory]=useState('');
  const {user,loading}=useAuth();
  const {data,error}=useEducation(loading?null:`/api/education/catalogue?viewer=${user?'member':'guest'}`);
  const {data:membership}=useEducation(loading?null:'/api/membership/plans');
  const plan=membership?.checkout && membership.plans?.find((item) => item.payment_configured);
  const products=data?.products || [];
  const categories=[...new Map(products.map((product) => [product.category,product.category_name]))];
  return <Layout><SEO title="The Library: Guides and Resources | Unboxed Together" description="Browse free and paid Unboxed Together guides, worksheets and publications about food, labels and wellbeing. No account needed to browse." path="/education" />
    <section className="edu-hero"><div className="edu-shell edu-hero-inner"><div><h1>The Library<span>.</span></h1><p>Guides, worksheets and publications for people who want to know more about their food and build habits that work for them. Browse freely — sign in to see what is already in your library.</p></div><div className="edu-hero-index" aria-hidden="true"><span>01</span><span>FOOD AWARENESS<br />WELLBEING<br />PRACTICAL LEARNING</span></div></div></section>
    <section className="edu-shell edu-content" aria-labelledby="edu-catalogue"><div className="edu-section-header"><div><p className="edu-eyebrow">Browse the collection</p><h2 id="edu-catalogue">Explore our publications</h2></div>{categories.length>1 && <label>Category<select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All resources</option>{categories.map(([id,name]) => <option key={id} value={id}>{name}</option>)}</select></label>}</div>
      {plan && <aside className="edu-promo" aria-label="Membership"><strong>{plan.name} · {priceLabel(plan.amount,plan.currency)} per {plan.billing_interval==='year'?'year':'month'}</strong> {plan.summary} <Link className="edu-text-link" href="/membership">View membership</Link></aside>}
      {error?<p role="alert">{error}</p>:!data?<p role="status" className="edu-loading">Loading the collection…</p>:!products.length?<p className="edu-empty">New resources are being prepared.</p>:<div className="edu-grid">{products.filter((product) => !category || product.category===category).map((product) => <PublicationCard key={product.slug} product={product} />)}</div>}
    </section>
  </Layout>;
}
