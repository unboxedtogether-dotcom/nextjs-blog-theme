import { useState } from 'react';
import Link from 'next/link';
import { completeGuide,educationRequest,useEducation,dateLabel,priceLabel } from './Publications';
import { defaultNavigation, updateLegacyNavigation } from '../../utils/site-navigation';

const root='/api/admin/education';
const fresh={slug:'',category:'guides',title:'',author:'Unboxed Together',summary:'',description:'',status:'draft',price_type:'free',online:true,downloadable:false,printable:false,watermark:true,format:'Digital guide',amount:499,currency:'gbp'};
const textFields=[['slug','Product URL slug'],['title','Title'],['author','Authors'],['format','Format'],['summary','Short description'],['description','Full description'],['includes','What it includes'],['audience','Intended audience'],['author_bio','Author information'],['terms','Purchase & access terms']];
const toggles=[['online','Online reading'],['downloadable','PDF download'],['printable','Printing controls'],['watermark','Personalised watermark'],['preview_enabled','Public sample'],['complimentary','Complimentary access eligible'],['updates_included','Include future editions'],['featured','Featured']];
const slugify=(value) => value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const localDate=(value) => value ? String(value).slice(0,16) : '';

function ProductEditor({data,save}) {
  const [selected,setSelected]=useState('');
  const [product,setProduct]=useState(fresh);
  const [category,setCategory]=useState('');
  const [kind,setKind]=useState('publication');
  const [publishing,setPublishing]=useState(false);
  const patch=(key,value) => setProduct((old) => ({...old,[key]:value}));
  const choose=(slug) => {
    setSelected(slug);
    const record=data.products.find((item) => item.slug===slug);
    setProduct(record?{...record,tiers:data.benefits.filter((item) => item.product===slug).map((item) => item.tier_id)}:{...fresh,tiers:[]});
  };
  return <div className="edu-admin">
    <form className="edu-panel" onSubmit={(event) => {event.preventDefault();save('category',{slug:slugify(category),name:category}).then((ok) => {if(ok) setCategory('');});}}><h3>Resource categories</h3><p>{data.categories.map((item) => item.name).join(' · ')}</p><label>Category name<input required value={category} onChange={(event) => setCategory(event.target.value)} /></label><button className="edu-button">Save category</button></form>
    <section className="edu-panel"><h3>Products</h3><label>Choose a product<select value={selected} onChange={(event) => choose(event.target.value)}><option value="">Create product</option>{data.products.map((item) => <option key={item.slug} value={item.slug}>{item.title} — {item.status}</option>)}</select></label>
    {data.sandbox && selected===completeGuide && data.products.some((item) => item.slug===selected && item.status==='draft') && <div>
      <p>This uses the saved guide to create or reuse a £4.99 Stripe test price and publish the listing in this preview only. Save any edits first; customers won’t be charged.</p>
      <button className="edu-button" type="button" disabled={publishing} onClick={async () => {
        setPublishing(true);
        try { if (await save('publish-guide-sandbox',{})) choose(''); } finally { setPublishing(false); }
      }}>{publishing?'Publishing test listing…':'Publish guide for a test purchase'}</button>
    </div>}
    <form onSubmit={(event) => {event.preventDefault();save('product',product).then((ok) => {if(ok) setSelected(product.slug);});}}>
      <div className="edu-admin-grid">{textFields.map(([key,label],index) => <label key={key}>{label}{index>=5?<textarea rows="3" value={product[key] || ''} onChange={(event) => patch(key,event.target.value)} />:<input required={['slug','title','author','summary'].includes(key)} readOnly={key==='slug' && Boolean(selected)} value={product[key] || ''} onChange={(event) => patch(key,event.target.value)} />}</label>)}
      <label>Category<select value={product.category} onChange={(event) => patch('category',event.target.value)}>{data.categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
      <label>Status<select value={product.status} onChange={(event) => patch('status',event.target.value)}>{['draft','scheduled','published','hidden','archived'].map((item) => <option key={item}>{item}</option>)}</select></label>
      <label>Scheduled release (UTC)<input type="datetime-local" value={localDate(product.releases_at)} onChange={(event) => patch('releases_at',event.target.value?`${event.target.value}Z`:null)} /></label>
      <label>Display order<input type="number" value={product.position || 0} onChange={(event) => patch('position',event.target.value)} /></label>
      <label>Price type<select value={product.price_type} onChange={(event) => patch('price_type',event.target.value)}><option value="free">Free</option><option value="paid">Paid one-off</option></select></label>
      {product.price_type==='paid' && [['amount','Amount in minor units'],['currency','Currency code'],['stripe_product','Stripe Product ID'],['stripe_price','Stripe Price ID']].map(([key,label]) => <label key={key}>{label}<input value={product[key] ?? ''} onChange={(event) => patch(key,event.target.value)} /></label>)}
      </div><fieldset><legend>Delivery and access</legend>{toggles.map(([key,label]) => <label className="edu-checkbox" key={key}><input type="checkbox" checked={Boolean(product[key])} onChange={(event) => patch(key,event.target.checked)} />{label}</label>)}</fieldset>
      <fieldset><legend>Included in membership tiers</legend>{data.tiers.map((tier) => <label className="edu-checkbox" key={tier.id}><input type="checkbox" checked={(product.tiers || []).includes(tier.id)} onChange={(event) => patch('tiers',event.target.checked?[...(product.tiers || []),tier.id]:(product.tiers || []).filter((id) => id!==tier.id))} />{tier.name}</label>)}</fieldset>
      <button className="edu-button">Save product</button>
    </form></section>
    {selected && <><form className="edu-panel" onSubmit={(event) => {event.preventDefault();const form=event.currentTarget;const fields=new FormData(form);fields.set('slug',selected);fields.set('kind',kind);save('upload',fields).then((ok) => {if(ok) form.reset();});}}><h3>Publication and artwork</h3><p>Original PDFs are private. Cover and sample images may become public after publishing. Maximum 4 MB per file.</p><label>File purpose<select value={kind} onChange={(event) => setKind(event.target.value)}><option value="publication">Private original PDF</option><option value="cover">Cover image</option><option value="sample">Public sample image</option></select></label>
      {kind==='publication' && <><label>Edition<input name="edition" required /></label><label>Changes<textarea name="changes" rows="2" /></label></>}<label>File<input name="file" type="file" required accept={kind==='publication'?'application/pdf':'image/png,image/jpeg,image/webp'} /></label><button className="edu-button">Upload file</button></form>
      <section className="edu-panel"><h3>Edition history</h3>{data.versions.filter((edition) => edition.product===selected).map((edition) => <article key={edition.id}><strong>{edition.edition} · {edition.page_count} pages</strong><p>{edition.changes} · Uploaded {dateLabel(edition.uploaded_at)} by {edition.uploaded_by || 'Initial import'} · {edition.published_at?`Available ${dateLabel(edition.published_at)}`:'Unreleased'}</p><div className="edu-actions"><Link href={`/members/reader/${selected}?preview=1&version=${edition.id}`}>Preview in Unboxed Reader</Link>{!edition.published_at && <button type="button" onClick={() => save('edition',{id:edition.id})}>Release edition</button>}</div></article>)}</section></>}
  </div>;
}


const freshPlan={slug:'',tier_id:'',name:'',summary:'',description:'',terms:'',status:'draft',position:0,amount:499,currency:'gbp',billing_interval:'month',stripe_product:'',stripe_price:'',includes:[]};

function SandboxSetup({data,save}) {
  const [busy,setBusy]=useState(false);
  if (!data.sandbox) return <section className="edu-panel"><h3>Stripe environment</h3><p>{data.live?'Live payments are enabled in this environment.':data.checkout?'Checkout is enabled.':'Checkout is off in this environment. Paid products and memberships cannot be published here.'}</p>
    {!data.checkout && data.liveStatus && <><p>Live checkout needs every item below. Only the kind of credential is shown, never its value. After changing an environment variable in Netlify, trigger a new production deploy.</p><ul className="edu-checklist">{data.liveStatus.map((item) => <li key={item.check}><strong>{item.ok?'✓ Ready':'✗ Needs attention'}</strong> · {item.check} · found: {item.found}</li>)}</ul></>}</section>;
  return <section className="edu-panel"><h3>Prepare sandbox catalogue</h3><p>Creates or reuses the Stripe sandbox product and £4.99 price for the Complete Guide and Tier 1 (monthly), sets up the billing portal, and publishes both in this test environment only. Running it again never creates duplicates. The live site and live Stripe account are not changed.</p>
    <button className="edu-button" type="button" disabled={busy} onClick={async () => {setBusy(true);try {await save('prepare-sandbox',{});} finally {setBusy(false);}}}>{busy?'Preparing sandbox…':'Prepare sandbox products, prices and portal'}</button></section>;
}

function PlanEditor({data,save}) {
  const [selected,setSelected]=useState('');
  const [plan,setPlan]=useState(freshPlan);
  const [tier,setTier]=useState({id:'',name:''});
  const patch=(key,value) => setPlan((old) => ({...old,[key]:value}));
  const choose=(slug) => {
    setSelected(slug);
    const record=data.plans.find((item) => item.slug===slug);
    setPlan(record?{...freshPlan,...record,stripe_product:record.stripe_product || '',stripe_price:record.stripe_price || '',includes:record.includes.map((item) => item.slug)}:freshPlan);
  };
  return <div className="edu-admin">
    <SandboxSetup data={data} save={save} />
    <form className="edu-panel" onSubmit={(event) => {event.preventDefault();save('tier',{id:slugify(tier.id || tier.name),name:tier.name}).then((ok) => {if(ok) setTier({id:'',name:''});});}}><h3>Membership tiers</h3><p>{data.tiers.map((item) => `${item.name} (${item.id})`).join(' · ')}</p><label>Tier name<input required value={tier.name} onChange={(event) => setTier((old) => ({...old,name:event.target.value}))} /></label><label>Tier ID (optional)<input value={tier.id} onChange={(event) => setTier((old) => ({...old,id:event.target.value}))} /></label><button className="edu-button">Save tier</button></form>
    <section className="edu-panel"><h3>Membership plans</h3><label>Choose a plan<select value={selected} onChange={(event) => choose(event.target.value)}><option value="">Create plan</option>{data.plans.map((item) => <option key={item.slug} value={item.slug}>{item.name} — {item.status}</option>)}</select></label>
      <form onSubmit={(event) => {event.preventDefault();save('plan',{...plan,amount:Number(plan.amount)}).then((ok) => {if(ok) setSelected(plan.slug);});}}>
        <div className="edu-admin-grid">
          <label>Plan URL slug<input required readOnly={Boolean(selected)} value={plan.slug} onChange={(event) => patch('slug',slugify(event.target.value))} /></label>
          <label>Name<input required value={plan.name} onChange={(event) => patch('name',event.target.value)} /></label>
          <label>Membership tier<select required value={plan.tier_id} onChange={(event) => patch('tier_id',event.target.value)}><option value="">Choose a tier</option>{data.tiers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Status<select value={plan.status} onChange={(event) => patch('status',event.target.value)}>{['draft','published','hidden','archived'].map((item) => <option key={item}>{item}</option>)}</select></label>
          <label>Amount in minor units<input value={plan.amount ?? ''} onChange={(event) => patch('amount',event.target.value)} /></label>
          <label>Currency code<input value={plan.currency || ''} onChange={(event) => patch('currency',event.target.value)} /></label>
          <label>Billing interval<select value={plan.billing_interval} onChange={(event) => patch('billing_interval',event.target.value)}><option value="month">Monthly</option><option value="year">Yearly</option></select></label>
          <label>Display order<input type="number" value={plan.position || 0} onChange={(event) => patch('position',event.target.value)} /></label>
          <label>Stripe Product ID ({data.live?'live':'sandbox'})<input value={plan.stripe_product || ''} onChange={(event) => patch('stripe_product',event.target.value)} /></label>
          <label>Stripe recurring Price ID ({data.live?'live':'sandbox'})<input value={plan.stripe_price || ''} onChange={(event) => patch('stripe_price',event.target.value)} /></label>
          {[['summary','Short description'],['description','Full description'],['terms','Membership terms']].map(([key,label]) => <label key={key}>{label}<textarea rows="3" value={plan[key] || ''} onChange={(event) => patch(key,event.target.value)} /></label>)}
        </div>
        <fieldset><legend>Content included with this tier</legend>{data.products.map((product) => <label className="edu-checkbox" key={product.slug}><input type="checkbox" checked={plan.includes.includes(product.slug)} onChange={(event) => patch('includes',event.target.checked?[...plan.includes,product.slug]:plan.includes.filter((slug) => slug!==product.slug))} />{product.title}</label>)}</fieldset>
        <p>Publishing checks the Stripe price for this environment. Prices and Stripe IDs are stored separately for sandbox and live, so editing here never changes the other environment.</p>
        <button className="edu-button">Save plan</button>
      </form></section>
  </div>;
}

function AccessEditor({data,save}) {
  const [member,setMember]=useState('');
  const [search,setSearch]=useState('');
  const [reference,setReference]=useState('');
  const [lookup,setLookup]=useState('');
  const [refresh,setRefresh]=useState(0);
  const {data:people}=useEducation(search.trim().length>=2?`${root}/members?member=${encodeURIComponent(search)}`:null);
  const {data:grants}=useEducation(`${root}/grants?member=${encodeURIComponent(member)}&refresh=${refresh}`);
  const {data:licence}=useEducation(lookup?`${root}/licence?reference=${encodeURIComponent(lookup)}`:null);
  return <div className="edu-admin"><form className="edu-panel" onSubmit={(event) => {event.preventDefault();const fields=Object.fromEntries(new FormData(event.currentTarget));save('grant',{...fields,member,expires:fields.expires?`${fields.expires}Z`:null}).then((ok) => {if(ok) setRefresh((value) => value+1);});}}><h3>Grant complimentary access</h3>
    <label>Search member name or email<input value={search} onChange={(event) => {setSearch(event.target.value);setMember('');}} /></label><label>Member<select required value={member} onChange={(event) => setMember(event.target.value)}><option value="">Select a member</option>{people?.members.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {item.account_email}</option>)}</select></label><label>Product<select name="product" required><option value="">Choose a product</option>{data.products.filter((item) => item.complimentary).map((item) => <option key={item.slug} value={item.slug}>{item.title}</option>)}</select></label><label>Reason<textarea name="reason" required rows="3" /></label><label>Optional expiry (UTC)<input name="expires" type="datetime-local" /></label><button className="edu-button">Grant access</button></form>
    <section className="edu-panel"><h3>Complimentary grants</h3>{grants?.grants.map((item) => <div key={item.id}><strong>{item.display_name} · {item.product}</strong><p>{item.reason} · {dateLabel(item.granted_at)} · {item.expires_at?`Ends ${dateLabel(item.expires_at)}`:'No expiry'} · Licence {item.reference}</p>{item.revoked_at?<span>Revoked</span>:<button type="button" onClick={() => save('revoke',{id:item.id}).then((ok) => {if(ok) setRefresh((value) => value+1);})}>Revoke this grant</button>}</div>)}</section>
    <form className="edu-panel" onSubmit={(event) => {event.preventDefault();setLookup(reference.trim());}}><h3>Find a library licence</h3><label>Licence reference<input required value={reference} onChange={(event) => setReference(event.target.value)} /></label><button className="edu-button">Look up licence</button>{licence && (!licence.grants.length?<p>No matching licence.</p>:licence.grants.map((item,index) => <p key={item.id || index}>{item.display_name} · {item.product} · {item.source || 'Membership licence'} {item.revoked_at && '· Revoked'}</p>))}</form>
  </div>;
}

function SiteEditor({data,save}) {
  const provided=data.links ? updateLegacyNavigation(data.links) : defaultNavigation;
  const [links,setLinks]=useState(() => [...provided,...defaultNavigation.filter((link) => !provided.some((item) => item.href===link.href)),...data.products.filter((item) => !provided.some((link) => link.href===`/education/${item.slug}`)).map((item) => ({href:`/education/${item.slug}`,label:item.title,group:'off'}))]);
  const [campaign,setCampaign]=useState(data.campaigns[0] || {id:'',product:'',headline:'',description:'',priority:0,audience:'all',paths:[]});
  const patch=(key,value) => setCampaign((old) => ({...old,[key]:value}));
  const change=(index,fields) => setLinks((previous) => previous.map((item,position) => position===index?{...item,...fields}:item));
  const move=(index,offset) => setLinks((previous) => {const next=previous.slice();[next[index],next[index+offset]]=[next[index+offset],next[index]];return next;});
  return <div className="edu-admin"><form className="edu-panel" onSubmit={(event) => {event.preventDefault();save('navigation',{links});}}><h3>Navigation management</h3><p>Home, Food Database, Education &amp; Guides, account and legal destinations stay available.</p>{links.map((link,index) => <div className="edu-actions edu-nav-editor" key={link.href}><strong>{link.label}</strong><select aria-label={`Position for ${link.label}`} value={link.group} onChange={(event) => change(index,{group:event.target.value})}><option value="main">Main navigation</option><option value="explore">Explore</option><option value="off">Hidden</option></select><label className="edu-checkbox"><input type="checkbox" checked={Boolean(link.featured)} onChange={(event) => change(index,{featured:event.target.checked})} />Feature</label><button type="button" disabled={index===0} onClick={() => move(index,-1)} aria-label={`Move ${link.label} up`}>↑</button><button type="button" disabled={index===links.length-1} onClick={() => move(index,1)} aria-label={`Move ${link.label} down`}>↓</button></div>)}
    <h4>Preview main navigation</h4><p>Home · Food Database · {links.filter((link) => link.group==='main').map((link) => link.label).join(' · ')} · Education &amp; Guides · Explore · My Account</p><h4>Preview Explore</h4><p>{links.filter((link) => link.group==='explore').map((link) => link.label).join(' · ')}</p><button className="edu-button">Save navigation</button></form>
    <form className="edu-panel" onSubmit={(event) => {event.preventDefault();save('campaign',{...campaign,paths:Array.isArray(campaign.paths)?campaign.paths:campaign.paths.split(',').map((path) => path.trim()).filter(Boolean)});}}><h3>Promotional campaigns</h3><label>Load a campaign<select value={data.campaigns.some((item) => item.id===campaign.id)?campaign.id:''} onChange={(event) => setCampaign(data.campaigns.find((item) => item.id===event.target.value) || {id:'',product:'',headline:'',description:'',priority:0,audience:'all',paths:[]})}><option value="">New campaign</option>{data.campaigns.map((item) => <option key={item.id} value={item.id}>{item.headline}</option>)}</select></label>
      <label>Campaign ID<input required value={campaign.id} onChange={(event) => patch('id',event.target.value)} /></label><label>Product<select required value={campaign.product} onChange={(event) => patch('product',event.target.value)}><option value="">Select product</option>{data.products.map((item) => <option key={item.slug} value={item.slug}>{item.title}</option>)}</select></label>
      {[['headline','Headline'],['description','Description'],['priority','Priority'],['paths','Eligible URLs (comma separated, blank means all eligible pages)']].map(([key,label]) => <label key={key}>{label}<input value={Array.isArray(campaign[key])?campaign[key].join(', '):campaign[key]} onChange={(event) => patch(key,event.target.value)} /></label>)}
      {['starts_at','ends_at'].map((key) => <label key={key}>{key==='starts_at'?'Starts (UTC)':'Ends (UTC)'}<input type="datetime-local" value={localDate(campaign[key])} onChange={(event) => patch(key,event.target.value?`${event.target.value}Z`:null)} /></label>)}<label>Audience<select value={campaign.audience} onChange={(event) => patch('audience',event.target.value)}><option value="all">All eligible visitors</option><option value="guests">Guests</option><option value="members">Members without access</option></select></label><label className="edu-checkbox"><input type="checkbox" checked={Boolean(campaign.enabled)} onChange={(event) => patch('enabled',event.target.checked)} />Enabled</label>
      <p className="edu-promo"><strong>{campaign.headline || 'Banner preview'}</strong> {campaign.description} {data.products.filter((item) => item.slug===campaign.product && item.amount).map((item) => <span key={item.slug}>{priceLabel(item.amount,item.currency)} — Buy now</span>)}</p><button className="edu-button">Save campaign</button></form>
  </div>;
}

export function AdminEducation() {
  const [section,setSection]=useState('Products');
  const [revision,setRevision]=useState(0);
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const [snapshot,setSnapshot]=useState(null);
  const {data,error}=useEducation(`${root}/settings?revision=${revision}`);
  const current=data || snapshot;
  const save=async (action,body) => {
    if (busy) return false;
    setBusy(true);setMessage('');
    try { const result=await educationRequest(`${root}/${action}`,body);setSnapshot(current);setRevision((value) => value+1);setMessage(result.steps?`Done: ${result.steps.join(' · ')}.`:'Saved.');return true; }
    catch (failure) {setMessage(failure.message);return false;} finally {setBusy(false);}
  };
  return <section className="edu-admin"><h2>Products &amp; Education</h2><div className="edu-actions">{['Products','Membership plans','Complimentary access','Navigation & promotions'].map((name) => <button key={name} type="button" aria-pressed={section===name} onClick={() => setSection(name)}>{name}</button>)}</div>{busy && <p role="status">Saving…</p>}{(message || error) && <p role="status">{message || error}</p>}{!current?<p>Loading education settings…</p>:section==='Products'?<ProductEditor data={current} save={save} />:section==='Membership plans'?<PlanEditor data={current} save={save} />:section==='Complimentary access'?<AccessEditor data={current} save={save} />:<SiteEditor data={current} save={save} />}</section>;
}

export function AdminEducationSales() {
  const [filter,setFilter]=useState('');
  const [revision,setRevision]=useState(0);
  const [message,setMessage]=useState('');
  const {data,error}=useEducation(`${root}/sales?${filter}&revision=${revision}`);
  const refund=async (order) => {
    if (!window.confirm(`Refund ${priceLabel(order.amount-order.refunded,order.currency)} in full for this order? Purchase access for this order will be withdrawn.`)) return;
    setMessage('Requesting the refund from Stripe…');
    try {await educationRequest('/api/education-payments/refund',{id:order.id});setMessage('Refund requested. Access updates when Stripe confirms it.');setRevision((value) => value+1);}
    catch (failure) {setMessage(failure.message);}
  };
  const reconcile=async (id) => {
    setMessage('Checking the payment with Stripe…');
    try {await educationRequest('/api/education-payments/reconcile',{id});setMessage('Order checked.');setRevision((value) => value+1);}
    catch (failure) {setMessage(failure.message);}
  };
  return <section className="edu-admin"><h2>Orders &amp; Sales</h2><p>{data?.live?'Live payments':'Test payment records'} · Sales are confirmed order totals. Net sales subtract recorded refunds, not Stripe fees, tax remittances or payouts. Free and complimentary counts are grants, not sales.</p>
    <form className="edu-filters" onSubmit={(event) => {event.preventDefault();setFilter(new URLSearchParams(new FormData(event.currentTarget)).toString());}}><label>Member or order<input name="search" /></label><label>Product slug<input name="product" /></label><label>From<input type="date" name="from" /></label><label>Through<input type="date" name="to" /></label><label>Payment status<select name="status"><option value="">All</option>{['paid','pending','failed','expired','refunded','partially_refunded','disputed'].map((item) => <option key={item}>{item}</option>)}</select></label><label>Fulfilment<select name="fulfilment"><option value="">All</option><option value="fulfilled">Delivered</option><option value="unfulfilled">Not delivered</option></select></label><button className="edu-button">Apply filters</button><a href={`${root}/export?${filter}`}>Export CSV</a></form>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    {data && <><p>Free resources obtained: {data.grants.free} · Complimentary access grants: {data.grants.complimentary}</p>{data.totals.map((item) => <article className="edu-panel" key={`${item.product}-${item.currency}`}><strong>{item.title}</strong><p>{item.completed} completed / products sold · Sales {priceLabel(item.sales,item.currency)} · Discounts {priceLabel(item.discounts,item.currency)} · Refunds {priceLabel(item.refunds,item.currency)} · Net {priceLabel(item.sales-item.refunds,item.currency)} · {item.pending} pending · {item.failed} failed · {item.disputed} disputed</p></article>)}
    {!data.rows.length && <p>No orders match these filters.</p>}{data.rows.map((order) => <article className="edu-panel" key={order.id}><strong>{order.title} · {order.state} · {priceLabel(order.amount,order.currency)}</strong><p>{order.display_name} · {order.account_email} · {dateLabel(order.created_at)} · {order.fulfilled?'Purchase access active':'Purchase access not active'}</p><p>Order {order.id}{order.payment_intent && <> · <a href={`https://dashboard.stripe.com/${data.live?'':'test/'}payments/${order.payment_intent}`} target="_blank" rel="noreferrer">Open Stripe transaction</a></>}</p><div className="edu-actions"><button type="button" onClick={() => reconcile(order.id)}>Reconcile with Stripe</button>{['paid','partially_refunded'].includes(order.state) && <button type="button" onClick={() => refund(order)}>Refund in full</button>}</div></article>)}</>}
  </section>;
}

const stateNames={active:'Active',trialing:'Trial',past_due:'Past due',unpaid:'Unpaid',canceled:'Cancelled',incomplete:'Incomplete',incomplete_expired:'Incomplete (expired)',paused:'Paused'};

export function AdminSubscriptions() {
  const [filter,setFilter]=useState('');
  const [revision,setRevision]=useState(0);
  const [message,setMessage]=useState('');
  const {data,error}=useEducation(`${root}/subscriptions?${filter}&revision=${revision}`);
  const act=async (action,body,question,done) => {
    if (question && !window.confirm(question)) return;
    setMessage('Contacting Stripe…');
    try {await educationRequest(`${root}/${action}`,body);setMessage(done);setRevision((value) => value+1);}
    catch (failure) {setMessage(failure.message);}
  };
  const stripeBase=`https://dashboard.stripe.com/${data?.live?'':'test/'}`;
  return <section className="edu-admin"><h2>Subscriptions</h2><p>{data?.live?'Live subscriptions':'Test (sandbox) subscription records'} · Monthly recurring is the sum of active plans not set to cancel. Collected and refunded are invoice totals, not Stripe fees or payouts.</p>
    <form className="edu-filters" onSubmit={(event) => {event.preventDefault();setFilter(new URLSearchParams(new FormData(event.currentTarget)).toString());}}><label>Member, subscription or Stripe ID<input name="search" /></label><label>Status<select name="status"><option value="">All</option>{['pending',...Object.keys(stateNames),'expired'].map((item) => <option key={item} value={item}>{stateNames[item] || item}</option>)}</select></label><button className="edu-button">Apply filters</button></form>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
    {data && <>{data.totals.map((item) => <article className="edu-panel" key={`${item.name}-${item.currency}`}><strong>{item.name}</strong><p>{item.active} active · {item.cancelling} cancelling at period end · {item.past_due} past due · {item.cancelled} cancelled · Monthly recurring {priceLabel(item.monthly_recurring,item.currency)} · Collected {priceLabel(item.collected,item.currency)} · Refunded {priceLabel(item.refunded,item.currency)}</p></article>)}
      {!data.rows.length && <p>No subscriptions match these filters.</p>}
      {data.rows.map((row) => <article className="edu-panel" key={row.id}><strong>{row.name} · {stateNames[row.status] || row.status}{row.cancel_at_period_end && row.status!=='canceled' ? ' · cancels at period end' : ''} · {priceLabel(row.amount,row.currency)}/{row.billing_interval}</strong>
        <p>{row.display_name || 'Unknown member'} · {row.account_email || '—'} · Started {dateLabel(row.started_at || row.created_at)}{row.current_period_end && ` · Period ends ${dateLabel(row.current_period_end)}`}{row.ended_at && ` · Ended ${dateLabel(row.ended_at)}`}</p>
        <p>Subscription {row.id}{row.stripe_subscription && <> · <a href={`${stripeBase}subscriptions/${row.stripe_subscription}`} target="_blank" rel="noreferrer">Open in Stripe</a></>}</p>
        {row.invoices.length>0 && <ul>{row.invoices.map((invoice) => <li key={invoice.id}>{invoice.number || invoice.id} · {invoice.status} · {priceLabel(invoice.amount_paid,invoice.currency)}{invoice.amount_refunded>0 && ` · refunded ${priceLabel(invoice.amount_refunded,invoice.currency)}`} · {dateLabel(invoice.paid_at)} {invoice.payment_intent && invoice.amount_paid>invoice.amount_refunded && <button type="button" onClick={() => act('invoice-refund',{id:invoice.id},`Refund ${priceLabel(invoice.amount_paid-invoice.amount_refunded,invoice.currency)} for this invoice? This does not cancel the membership.`,'Refund requested.')}>Refund invoice</button>}</li>)}</ul>}
        <div className="edu-actions"><button type="button" onClick={() => act('subscription-sync',{id:row.id},null,'Subscription checked with Stripe.')}>Reconcile with Stripe</button>
          {['active','trialing','past_due','unpaid','paused','incomplete'].includes(row.status) && row.stripe_subscription && <>{!row.cancel_at_period_end && <button type="button" onClick={() => act('subscription-cancel',{id:row.id,immediately:false},'Cancel at the end of the current period? The member keeps access until then.','Set to cancel at period end.')}>Cancel at period end</button>}<button type="button" onClick={() => act('subscription-cancel',{id:row.id,immediately:true},'Cancel immediately? Included content is withdrawn now. This does not refund any payment.','Cancelled immediately.')}>Cancel immediately</button></>}</div>
      </article>)}</>}
  </section>;
}
