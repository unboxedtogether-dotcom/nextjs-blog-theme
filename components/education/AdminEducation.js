import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { completeGuide,foodGuide,educationRequest,useEducation,dateLabel,priceLabel } from './Publications';
import { defaultNavigation, updateLegacyNavigation } from '../../utils/site-navigation';
import { pdfPartSize, pdfUploadLimit } from '../../utils/publication-upload.mjs';
import { toMinorUnits, toPounds } from '../../utils/money.mjs';
import { ConfirmDialog, Pager, SaveStatus, StatusPill } from '../members/AdminUi';

const root='/api/admin/education';
const coverNotes={created:'The first page is now the cover.',kept:'The existing cover was kept.',failed:'The PDF is saved, but a cover could not be made from its first page. Upload a cover image instead.'};
const fresh={slug:'',category:'guides',title:'',author:'Unboxed Together',summary:'',description:'',status:'draft',price_type:'free',online:true,downloadable:false,printable:false,watermark:true,format:'Digital guide',price:'4.99',currency:'gbp'};
const textFields=[['slug','Product URL slug'],['title','Title'],['author','Authors'],['format','Format'],['summary','Short description'],['description','Full description'],['includes','What it includes'],['audience','Intended audience'],['author_bio','Author information'],['terms','Purchase & access terms']];
const toggles=[['online','Online reading'],['downloadable','PDF download'],['printable','Printing controls'],['watermark','Personalised watermark'],['preview_enabled','Public sample'],['updates_included','Include future editions'],['featured','Featured']];
const slugify=(value) => value.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');
const localDate=(value) => value ? String(value).slice(0,16) : '';


const statusNames={draft:'Draft',scheduled:'Scheduled',published:'Published',hidden:'Hidden',archived:'Archived'};
const statusTone={draft:'grey',scheduled:'blue',published:'green',hidden:'amber',archived:'grey'};
// Plain description of how a product is obtained, so a £4.99 one-off guide
// is never confused with the £4.99 monthly membership.
function accessKinds(product,benefits) {
  const kinds=[product.price_type==='paid'?`One-off purchase${product.amount?` (${priceLabel(product.amount,product.currency)})`:''}`:'Free'];
  if (benefits.some((item) => item.product===product.slug)) kinds.push('Included with membership');
  return kinds;
}
const priceError=(value) => (value==='' || Number.isNaN(toMinorUnits(value)) || toMinorUnits(value)<1 ? 'Enter the price in pounds and pence, for example 4.99.' : '');

function ProductEditor({data,save,status,readinessFilter}) {
  const [selected,setSelected]=useState('');
  const [product,setProduct]=useState(fresh);
  const [category,setCategory]=useState('');
  const [kind,setKind]=useState('publication');
  const [publishing,setPublishing]=useState(false);
  const [confirmPrice,setConfirmPrice]=useState(false);
  const [onlyAttention,setOnlyAttention]=useState(readinessFilter==='attention');
  const patch=(key,value) => setProduct((old) => ({...old,[key]:value}));
  const load=(slug,source=data) => {
    setSelected(slug);setConfirmPrice(false);
    const record=source.products.find((item) => item.slug===slug);
    setProduct(record?{...record,price:toPounds(record.amount),tiers:source.benefits.filter((item) => item.product===slug).map((item) => item.tier_id)}:{...fresh,tiers:[]});
  };
  const readiness=new Map((data.readiness || []).map((item) => [item.slug,item]));
  const listed=onlyAttention?data.products.filter((item) => readiness.get(item.slug)?.needsAttention):data.products;
  const current=readiness.get(selected);
  const savedGuide=data.products.find(item=>item.slug===selected);
  const canLink=Boolean(data.checkout && savedGuide?.status==='draft' && savedGuide.price_type==='paid' &&
    savedGuide.title===product.title && savedGuide.amount>0 && savedGuide.amount===toMinorUnits(product.price) &&
    savedGuide.currency==='gbp' && product.currency==='gbp' && !savedGuide.stripe_price && !savedGuide.stripe_product &&
    !product.stripe_price && !product.stripe_product &&
    [...textFields.map(([name])=>name),...toggles.map(([name])=>name),'position','category','releases_at'].every(name=>savedGuide[name]===product[name]) &&
    JSON.stringify(product.tiers)===JSON.stringify(data.benefits.filter(item=>item.product===selected).map(item=>item.tier_id)));
  const paidError=product.price_type==='paid'?priceError(product.price ?? ''):'';
  const submit=async (event) => {
    event.preventDefault();
    if (paidError) return;
    const {amount:_amount,...rest}=product;
    const fresh=await save('product',{...rest,price:product.price_type==='paid'?product.price:''},`“${product.title}” saved as ${statusNames[product.status] || product.status}.`);
    if (fresh) load(product.slug,fresh);
  };
  return <div className="edu-admin">
    <section className="edu-panel"><h3>Products</h3>
      <p className="settings-note">Choose a product to edit it, or create a new one. Drafts can be incomplete; a product can only be published once everything it needs is in place.</p>
      <label className="edu-checkbox"><input type="checkbox" checked={onlyAttention} onChange={(event) => setOnlyAttention(event.target.checked)} />Only show published or scheduled products that are missing something</label>
      {!listed.length ? <p className="admin-empty-state">{onlyAttention?'Every published product has everything it needs.':'No products yet.'}</p> : (
        <ul className="edu-product-list">{listed.map((item) => {
          const check=readiness.get(item.slug);
          return <li key={item.slug}><button type="button" aria-pressed={selected===item.slug} onClick={() => load(item.slug)}>
            <strong>{item.title}</strong>
            <span><StatusPill tone={statusTone[item.status]}>{statusNames[item.status] || item.status}</StatusPill> {accessKinds(item,data.benefits).join(' · ')}</span>
            {check && !check.ready && <small className={check.needsAttention?'is-red':''}>Missing: {check.missing.join(', ')}</small>}
          </button></li>;
        })}</ul>
      )}
      <button className="edu-button secondary" type="button" onClick={() => load('')}>Create a new product</button>
    </section>
    <section className="edu-panel"><h3>{selected?`Edit “${product.title || selected}”`:'New product'}</h3>
    {current && !current.ready && <div className="admin-banner is-amber"><strong>Before this can be published it needs:</strong><ul>{current.missing.map((item) => <li key={item}>{item}</li>)}</ul></div>}
    {current?.ready && <p className="admin-save-status is-green">Everything needed to publish this product is in place.</p>}
    {selected===foodGuide && product.status==='draft' && product.price_type==='paid' &&
      <div className="edu-panel">
        <h4>Set up this guide</h4>
        <p>Save your one-off price in pounds. Upload the private PDF below, then preview the edition. Its first page becomes the cover unless you upload your own cover image. Release the edition before publishing the product.</p>
        <p>{savedGuide?.cover_key?'Cover image saved.':'No cover image yet. A blue title cover is shown until there is one.'}</p>
        {savedGuide?.stripe_product && savedGuide?.stripe_price ? <p>Stripe IDs saved. The price is checked again before publication.</p> :
          <>
            <p>{data.checkout?'Linking the saved price keeps this guide in draft.':'Stripe checkout is not configured for this environment.'}</p>
            <button type="button" className="edu-button secondary" disabled={!canLink || status.busy} onClick={()=>setConfirmPrice(true)}>
              {data.live?'Set up live Stripe price':'Set up test Stripe price'}
            </button>
            {!canLink && data.checkout && <p>Save changes first. Use GBP and leave both Stripe IDs blank for automatic setup.</p>}
          </>}
        {status.action==='link-food-guide-price' && <SaveStatus status={status} />}
        {confirmPrice && canLink && <ConfirmDialog title={data.live?'Create or link a live Stripe price?':'Create or link a test price?'}
          busy={status.busy} onCancel={()=>setConfirmPrice(false)} confirmLabel={data.live?'Confirm live price':'Confirm test price'} onConfirm={async()=>{
            try {
              const fresh=await save('link-food-guide-price',{live:data.live,amount:savedGuide.amount,title:savedGuide.title,confirm:true},'Stripe price verified. The guide is still in draft.');
              if(fresh) load(selected,fresh);
            } finally {setConfirmPrice(false);}
          }}>
          <p>{savedGuide.title} · {priceLabel(savedGuide.amount,'gbp')} once. This will create or reuse a Stripe product and verify its price. Nobody will be charged. Publication is a separate step.</p>
        </ConfirmDialog>}
      </div>}
    {data.sandbox && selected===completeGuide && data.products.some((item) => item.slug===selected && item.status==='draft') && <div>
      <p>This uses the saved guide to create or reuse a £4.99 Stripe test price and publish the listing in this preview only. Save any edits first; customers won’t be charged.</p>
      <button className="edu-button" type="button" disabled={publishing} onClick={async () => {
        setPublishing(true);
        try { const next=await save('publish-guide-sandbox',{},'Test listing published in this preview.'); if (next) load(selected,next); } finally { setPublishing(false); }
      }}>{publishing?'Publishing test listing…':'Publish guide for a test purchase'}</button>
    </div>}
    <form onSubmit={submit}>
      <div className="edu-admin-grid">{textFields.map(([key,label],index) => <label key={key}>{label}{index>=5?<textarea rows="3" value={product[key] || ''} onChange={(event) => patch(key,event.target.value)} />:<input required={['slug','title','author','summary'].includes(key)} readOnly={key==='slug' && Boolean(selected)} value={product[key] || ''} onChange={(event) => patch(key,key==='slug'?slugify(event.target.value):event.target.value)} />}</label>)}
      <label>Category<select value={product.category} onChange={(event) => patch('category',event.target.value)}>{data.categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
      <label>Status<select value={product.status} onChange={(event) => patch('status',event.target.value)}>{Object.entries(statusNames).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>Scheduled release (UTC)<input type="datetime-local" value={localDate(product.releases_at)} onChange={(event) => patch('releases_at',event.target.value?`${event.target.value}Z`:null)} /></label>
      <label>Display order<input type="number" value={product.position || 0} onChange={(event) => patch('position',event.target.value)} /></label>
      <label>How it is obtained<select value={product.price_type} onChange={(event) => patch('price_type',event.target.value)}><option value="free">Free</option><option value="paid">One-off purchase</option></select></label>
      {product.price_type==='paid' && <>
        <label>One-off price (£)<input inputMode="decimal" placeholder="4.99" aria-invalid={Boolean(paidError)} aria-describedby="product-price-help" value={product.price ?? ''} onChange={(event) => patch('price',event.target.value)} /><small id="product-price-help">{paidError || `Charged once. Stored as ${toMinorUnits(product.price)} pence.`}</small></label>
        <label>Currency code<input value={product.currency ?? 'gbp'} onChange={(event) => patch('currency',event.target.value)} /></label>
        <label>Stripe Product ID ({data.live?'live':'sandbox'})<input value={product.stripe_product ?? ''} onChange={(event) => patch('stripe_product',event.target.value)} /></label>
        <label>Stripe one-off Price ID ({data.live?'live':'sandbox'})<input value={product.stripe_price ?? ''} onChange={(event) => patch('stripe_price',event.target.value)} /></label>
      </>}
      </div><fieldset><legend>Delivery and access</legend>{toggles.map(([key,label]) => <label className="edu-checkbox" key={key}><input type="checkbox" checked={Boolean(product[key])} onChange={(event) => patch(key,event.target.checked)} />{label}</label>)}</fieldset>
      <fieldset><legend>Included with these membership tiers (members get it without buying)</legend>{data.tiers.map((tier) => <label className="edu-checkbox" key={tier.id}><input type="checkbox" checked={(product.tiers || []).includes(tier.id)} onChange={(event) => patch('tiers',event.target.checked?[...(product.tiers || []),tier.id]:(product.tiers || []).filter((id) => id!==tier.id))} />{tier.name}</label>)}</fieldset>
      <p className="settings-note">Prices and Stripe IDs are stored separately for the sandbox and live environments, so saving here never changes the other one.</p>
      <div className="edu-actions"><button className="edu-button" disabled={status.busy}>{status.busy && status.action==='product'?'Saving…':'Save product'}</button></div>
      {status.action==='product' && <SaveStatus status={status} />}
    </form></section>
    {selected && <><form className="edu-panel" onSubmit={async (event) => {
      event.preventDefault();
      const form=event.currentTarget;
      const fields=new FormData(form);
      fields.set('slug',selected);
      fields.set('kind',kind);
      const next=await save(kind==='publication'?'pdf-upload':'upload',fields,'File uploaded.');
      if (next) {form.reset();load(selected,next);}
    }}>
      <h3>Publication and artwork</h3>
      <p>Original PDFs are private. Online-only publications accept PDFs up to 50 MB. Downloadable editions, covers and samples have a 4 MB limit.</p>
      <fieldset disabled={status.busy}>
        <label>File purpose<select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="publication">Private original PDF</option><option value="cover">Cover image</option><option value="sample">Public sample image</option>
        </select></label>
        {kind==='publication' && <><label>Edition<input name="edition" required maxLength={80} /></label><label>Changes<textarea name="changes" rows="2" maxLength={4000} /></label></>}
        <label>File<input key={kind} name="file" type="file" required onChange={(event) => {
          const limit=kind==='publication' && !savedGuide?.downloadable?50:4;
          event.target.setCustomValidity(event.target.files[0]?.size>limit*1024*1024?`Choose a file no larger than ${limit} MB.`:'');
        }} accept={kind==='publication'?'application/pdf':'image/png,image/jpeg,image/webp'} /></label>
        <div className="edu-actions"><button className="edu-button">Upload file</button></div>
      </fieldset>
      {['upload','pdf-upload'].includes(status.action) && <SaveStatus status={status} />}
      {status.busy && status.action==='pdf-upload' && <progress aria-label="PDF upload progress" max={100} value={status.progress} />}
    </form>
      <section className="edu-panel"><h3>Edition history</h3>{!data.versions.some((edition) => edition.product===selected) && <p className="admin-empty-state">No editions uploaded yet.</p>}{data.versions.filter((edition) => edition.product===selected).map((edition) => <article key={edition.id}><strong>{edition.edition} · {edition.page_count} pages</strong><p>{edition.changes} · Uploaded {dateLabel(edition.uploaded_at)} by {edition.uploaded_by || 'Initial import'} · {edition.published_at?`Available ${dateLabel(edition.published_at)}`:'Unreleased'}</p><div className="edu-actions"><Link href={`/members/reader/${selected}?preview=1&version=${edition.id}`}>Preview in Unboxed Reader</Link>{!edition.published_at && <button type="button" disabled={status.busy} onClick={async () => {const next=await save('edition',{id:edition.id},`Edition ${edition.edition} released.`);if(next) load(selected,next);}}>Release edition</button>}</div></article>)}{status.action==='edition' && <SaveStatus status={status} />}</section></>}
    <form className="edu-panel" onSubmit={async (event) => {event.preventDefault();if(await save('category',{slug:slugify(category),name:category},`Category “${category}” saved.`)) setCategory('');}}><h3>Resource categories</h3><p>{data.categories.map((item) => item.name).join(' · ')}</p><label>Category name<input required value={category} onChange={(event) => setCategory(event.target.value)} /></label><div className="edu-actions"><button className="edu-button" disabled={status.busy}>Save category</button></div>{status.action==='category' && <SaveStatus status={status} />}</form>
  </div>;
}


const freshPlan={slug:'',tier_id:'',name:'',summary:'',description:'',terms:'',status:'draft',position:0,price:'4.99',currency:'gbp',billing_interval:'month',stripe_product:'',stripe_price:'',includes:[]};

function SandboxSetup({data,save,status}) {
  const [busy,setBusy]=useState(false);
  if (!data.sandbox) return <section className="edu-panel"><h3>Stripe environment</h3><p>{data.live?'Live payments are enabled in this environment.':data.checkout?'Checkout is enabled.':'Checkout is off in this environment. Paid products and memberships cannot be published here.'}</p>
    {!data.checkout && data.liveStatus && <><p>Live checkout needs every item below. Only the kind of credential is shown, never its value. After changing an environment variable in Netlify, trigger a new production deploy.</p><ul className="edu-checklist">{data.liveStatus.map((item) => <li key={item.check}><StatusPill tone={item.ok?'green':'amber'}>{item.ok?'Ready':'Needs attention'}</StatusPill> {item.check} · found: {item.found}</li>)}</ul></>}</section>;
  return <section className="edu-panel"><h3>Prepare sandbox catalogue</h3><p>Creates or reuses the Stripe sandbox product and £4.99 price for the Complete Guide (one-off) and Tier 1 (£4.99 monthly), sets up the billing portal, and publishes both in this test environment only. Running it again never creates duplicates. The live site and live Stripe account are not changed.</p>
    <div className="edu-actions"><button className="edu-button" type="button" disabled={busy} onClick={async () => {setBusy(true);try {await save('prepare-sandbox',{},'Sandbox catalogue prepared.');} finally {setBusy(false);}}}>{busy?'Preparing sandbox…':'Prepare sandbox products, prices and portal'}</button></div>{status.action==='prepare-sandbox' && <SaveStatus status={status} />}</section>;
}

function PlanEditor({data,save,status}) {
  const [selected,setSelected]=useState('');
  const [plan,setPlan]=useState(freshPlan);
  const [tier,setTier]=useState({id:'',name:''});
  const patch=(key,value) => setPlan((old) => ({...old,[key]:value}));
  const load=(slug,source=data) => {
    setSelected(slug);
    const record=source.plans.find((item) => item.slug===slug);
    setPlan(record?{...freshPlan,...record,price:toPounds(record.amount),stripe_product:record.stripe_product || '',stripe_price:record.stripe_price || '',includes:record.includes.map((item) => item.slug)}:freshPlan);
  };
  const error=priceError(plan.price ?? '');
  return <div className="edu-admin">
    <SandboxSetup data={data} save={save} status={status} />
    <section className="edu-panel"><h3>Membership plans (recurring subscriptions)</h3>
      <label>Choose a plan<select value={selected} onChange={(event) => load(event.target.value)}><option value="">Create plan</option>{data.plans.map((item) => <option key={item.slug} value={item.slug}>{item.name} — {statusNames[item.status] || item.status}{item.amount?` — ${priceLabel(item.amount,item.currency)} per ${item.billing_interval}`:''}</option>)}</select></label>
      <form onSubmit={async (event) => {event.preventDefault();if(error) return;const {amount:_amount,...rest}=plan;const next=await save('plan',rest,`“${plan.name}” saved as ${statusNames[plan.status] || plan.status}.`);if(next) load(plan.slug,next);}}>
        <div className="edu-admin-grid">
          <label>Plan URL slug<input required readOnly={Boolean(selected)} value={plan.slug} onChange={(event) => patch('slug',slugify(event.target.value))} /></label>
          <label>Name<input required value={plan.name} onChange={(event) => patch('name',event.target.value)} /></label>
          <label>Membership tier<select required value={plan.tier_id} onChange={(event) => patch('tier_id',event.target.value)}><option value="">Choose a tier</option>{data.tiers.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label>Status<select value={plan.status} onChange={(event) => patch('status',event.target.value)}>{['draft','published','hidden','archived'].map((item) => <option key={item} value={item}>{statusNames[item]}</option>)}</select></label>
          <label>Recurring price (£)<input inputMode="decimal" placeholder="4.99" aria-invalid={Boolean(error)} aria-describedby="plan-price-help" value={plan.price ?? ''} onChange={(event) => patch('price',event.target.value)} /><small id="plan-price-help">{error || `Charged every ${plan.billing_interval}. Stored as ${toMinorUnits(plan.price)} pence.`}</small></label>
          <label>Currency code<input value={plan.currency || ''} onChange={(event) => patch('currency',event.target.value)} /></label>
          <label>Billing interval<select value={plan.billing_interval} onChange={(event) => patch('billing_interval',event.target.value)}><option value="month">Monthly</option><option value="year">Yearly</option></select></label>
          <label>Display order<input type="number" value={plan.position || 0} onChange={(event) => patch('position',event.target.value)} /></label>
          <label>Stripe Product ID ({data.live?'live':'sandbox'})<input value={plan.stripe_product || ''} onChange={(event) => patch('stripe_product',event.target.value)} /></label>
          <label>Stripe recurring Price ID ({data.live?'live':'sandbox'})<input value={plan.stripe_price || ''} onChange={(event) => patch('stripe_price',event.target.value)} /></label>
          {[['summary','Short description'],['description','Full description'],['terms','Membership terms']].map(([key,label]) => <label key={key}>{label}<textarea rows="3" value={plan[key] || ''} onChange={(event) => patch(key,event.target.value)} /></label>)}
        </div>
        <fieldset><legend>Content included with this tier</legend>{data.products.map((product) => <label className="edu-checkbox" key={product.slug}><input type="checkbox" checked={plan.includes.includes(product.slug)} onChange={(event) => patch('includes',event.target.checked?[...plan.includes,product.slug]:plan.includes.filter((slug) => slug!==product.slug))} />{product.title}</label>)}</fieldset>
        <p className="settings-note">Publishing checks with Stripe that the recurring price, interval and currency match. Prices and Stripe IDs are stored separately for sandbox and live, so editing here never changes the other environment.</p>
        <div className="edu-actions"><button className="edu-button" disabled={status.busy}>{status.busy && status.action==='plan'?'Saving…':'Save plan'}</button></div>
        {status.action==='plan' && <SaveStatus status={status} />}
      </form></section>
    <form className="edu-panel" onSubmit={async (event) => {event.preventDefault();if(await save('tier',{id:slugify(tier.id || tier.name),name:tier.name},`Tier “${tier.name}” saved.`)) setTier({id:'',name:''});}}><h3>Membership tiers</h3><p>{data.tiers.map((item) => `${item.name} (${item.id})`).join(' · ')}</p><label>Tier name<input required value={tier.name} onChange={(event) => setTier((old) => ({...old,name:event.target.value}))} /></label><label>Tier ID (optional)<input value={tier.id} onChange={(event) => setTier((old) => ({...old,id:event.target.value}))} /></label><div className="edu-actions"><button className="edu-button" disabled={status.busy}>Save tier</button></div>{status.action==='tier' && <SaveStatus status={status} />}</form>
  </div>;
}

function AccessEditor({data,save,status}) {
  const [member,setMember]=useState('');
  const [search,setSearch]=useState('');
  const [reference,setReference]=useState('');
  const [lookup,setLookup]=useState('');
  const [refresh,setRefresh]=useState(0);
  const [page,setPage]=useState(1);
  const [revoke,setRevoke]=useState(null);
  const {data:people}=useEducation(search.trim().length>=2?`${root}/members?member=${encodeURIComponent(search)}`:null);
  const {data:grants}=useEducation(`${root}/grants?member=${encodeURIComponent(member)}&page=${page}&refresh=${refresh}`);
  const {data:licence}=useEducation(lookup?`${root}/licence?reference=${encodeURIComponent(lookup)}`:null);
  const titles=new Map(data.products.map((item) => [item.slug,item.title]));
  const released=new Set(data.versions.filter((item) => item.released).map((item) => item.product));
  const waiting=data.products.filter((item) => !released.has(item.slug));
  return <div className="edu-admin"><form className="edu-panel" onSubmit={async (event) => {event.preventDefault();const form=event.currentTarget;const fields=Object.fromEntries(new FormData(form));if(await save('grant',{...fields,member,expires:fields.expires?`${fields.expires}Z`:null},'Complimentary access granted.')){form.reset();setRefresh((value) => value+1);}}}><h3>Grant complimentary access</h3>
    <p className="settings-note">Give a member free access to any publication in the library, including drafts and hidden ones. It appears in their library straight away. It is separate from paid purchases and memberships and never changes a Stripe subscription.</p>
    <label>Search member name or email<input value={search} onChange={(event) => {setSearch(event.target.value);setMember('');setPage(1);}} /></label><label>Member<select required value={member} onChange={(event) => {setMember(event.target.value);setPage(1);}}><option value="">Select a member</option>{people?.members.map((item) => <option key={item.id} value={item.id}>{item.display_name} · {item.account_email}</option>)}</select></label><label>Publication<select name="product" required aria-describedby={waiting.length?'grant-waiting':undefined}><option value="">Choose a publication</option>{data.products.map((item) => <option key={item.slug} value={item.slug} disabled={!released.has(item.slug)}>{item.title}{item.status==='published'?'':` (${statusNames[item.status] || item.status})`}{released.has(item.slug)?'':' — no released edition'}</option>)}</select></label>
    {waiting.length>0 && <p className="settings-note" id="grant-waiting">Not available to grant yet: {waiting.map((item) => item.title).join(', ')}. Upload the PDF and choose “Release edition” in <Link href="/members/admin?tab=education">Products and education</Link> first.</p>}
    <label>Reason<textarea name="reason" required rows="3" /></label><label>Optional expiry (UTC)<input name="expires" type="datetime-local" /></label><div className="edu-actions"><button className="edu-button" disabled={status.busy}>Grant access</button></div>{['grant','revoke'].includes(status.action) && <SaveStatus status={status} />}</form>
    <section className="edu-panel"><h3>Complimentary grants{member?' for this member':''}</h3>{grants && !grants.grants.length && <p className="admin-empty-state">No complimentary grants{member?' for this member':''} yet.</p>}{grants?.grants.map((item) => <div key={item.id} className="edu-grant"><strong>{item.display_name} · {item.title || titles.get(item.product) || item.product}</strong><p>{item.reason} · Granted {dateLabel(item.granted_at)}{item.granted_by_name?` by ${item.granted_by_name}`:''} · {item.expires_at?`Ends ${dateLabel(item.expires_at)}`:'No expiry'} · Licence {item.reference}</p>{item.revoked_at?<StatusPill tone="grey">Revoked {dateLabel(item.revoked_at)}</StatusPill>:<button type="button" onClick={() => setRevoke(item)}>Revoke this grant…</button>}</div>)}
      {grants && <Pager page={grants.page} pages={grants.pages} total={grants.total} noun="grants" onPage={setPage} />}</section>
    <form className="edu-panel" onSubmit={(event) => {event.preventDefault();setLookup(reference.trim());}}><h3>Find a library licence</h3><label>Licence reference<input required value={reference} onChange={(event) => setReference(event.target.value)} /></label><div className="edu-actions"><button className="edu-button">Look up licence</button></div>{licence && (!licence.grants.length?<p>No matching licence.</p>:licence.grants.map((item,index) => <p key={item.id || index}>{item.display_name} · {titles.get(item.product) || item.product} · {item.source || 'Membership licence'} {item.revoked_at && '· Revoked'}</p>))}</form>
    {revoke && <ConfirmDialog title="Revoke complimentary access?" confirmLabel="Revoke access" danger busy={status.busy} onCancel={() => setRevoke(null)} onConfirm={async () => {const ok=await save('revoke',{id:revoke.id},'Grant revoked.');setRevoke(null);if(ok) setRefresh((value) => value+1);}}>
      <p>{revoke.display_name} loses complimentary access to {revoke.title || titles.get(revoke.product) || revoke.product}. Any purchase or membership access they have is not affected.</p>
    </ConfirmDialog>}
  </div>;
}

function NavigationEditor({data,save,status}) {
  const provided=data.links ? updateLegacyNavigation(data.links) : defaultNavigation;
  const [links,setLinks]=useState(() => [...provided,...defaultNavigation.filter((link) => !provided.some((item) => item.href===link.href)),...data.products.filter((item) => !provided.some((link) => link.href===`/education/${item.slug}`)).map((item) => ({href:`/education/${item.slug}`,label:item.title,group:'off'}))]);
  const change=(index,fields) => setLinks((previous) => previous.map((item,position) => position===index?{...item,...fields}:item));
  const move=(index,offset) => setLinks((previous) => {const next=previous.slice();[next[index],next[index+offset]]=[next[index+offset],next[index]];return next;});
  return <div className="edu-admin"><form className="edu-panel" onSubmit={(event) => {event.preventDefault();save('navigation',{links},'Website navigation saved. It updates on the website straight away.');}}><h3>Website navigation</h3><p>Home, Food Database, Education &amp; Guides, account and legal destinations stay available.</p>{links.map((link,index) => <div className="edu-actions edu-nav-editor" key={link.href}><strong>{link.label}</strong><select aria-label={`Position for ${link.label}`} value={link.group} onChange={(event) => change(index,{group:event.target.value})}><option value="main">Main navigation</option><option value="explore">Explore</option><option value="off">Hidden</option></select><label className="edu-checkbox"><input type="checkbox" checked={Boolean(link.featured)} onChange={(event) => change(index,{featured:event.target.checked})} />Feature</label><button type="button" disabled={index===0} onClick={() => move(index,-1)} aria-label={`Move ${link.label} up`}>↑</button><button type="button" disabled={index===links.length-1} onClick={() => move(index,1)} aria-label={`Move ${link.label} down`}>↓</button></div>)}
    <h4>Preview main navigation</h4><p>Home · Food Database · {links.filter((link) => link.group==='main').map((link) => link.label).join(' · ')} · Library · Explore · My Account</p><h4>Preview Explore</h4><p>{links.filter((link) => link.group==='explore').map((link) => link.label).join(' · ')}</p><div className="edu-actions"><button className="edu-button" disabled={status.busy}>Save navigation</button></div>{status.action==='navigation' && <SaveStatus status={status} />}</form>
  </div>;
}

const blankCampaign={id:'',product:'',headline:'',description:'',priority:0,audience:'all',paths:[]};
function PromotionEditor({data,save,status}) {
  const [campaign,setCampaign]=useState(data.campaigns[0] || blankCampaign);
  const [now]=useState(() => Date.now());
  const patch=(key,value) => setCampaign((old) => ({...old,[key]:value}));
  const state=(item) => !item.enabled?['grey','Disabled']:item.ends_at && Date.parse(item.ends_at)<now?['grey','Ended']:item.starts_at && Date.parse(item.starts_at)>now?['blue','Scheduled']:['green','Showing'];
  return <div className="edu-admin">
    <section className="edu-panel"><h3>Promotions and banners</h3>{!data.campaigns.length?<p className="admin-empty-state">No promotional banners yet. Create one below.</p>:<ul className="edu-product-list">{data.campaigns.map((item) => {const [tone,label]=state(item);return <li key={item.id}><button type="button" aria-pressed={campaign.id===item.id} onClick={() => setCampaign(item)}><strong>{item.headline}</strong><span><StatusPill tone={tone}>{label}</StatusPill> {data.products.find((product) => product.slug===item.product)?.title || item.product}</span></button></li>;})}</ul>}
      <button className="edu-button secondary" type="button" onClick={() => setCampaign(blankCampaign)}>Create a new banner</button></section>
    <form className="edu-panel" onSubmit={(event) => {event.preventDefault();save('campaign',{...campaign,paths:Array.isArray(campaign.paths)?campaign.paths:String(campaign.paths).split(',').map((path) => path.trim()).filter(Boolean)},`Banner “${campaign.headline}” saved.`);}}><h3>{data.campaigns.some((item) => item.id===campaign.id)?'Edit banner':'New banner'}</h3>
      <div className="edu-admin-grid"><label>Campaign ID<input required readOnly={data.campaigns.some((item) => item.id===campaign.id)} value={campaign.id} onChange={(event) => patch('id',slugify(event.target.value))} /></label><label>Product<select required value={campaign.product} onChange={(event) => patch('product',event.target.value)}><option value="">Select product</option>{data.products.map((item) => <option key={item.slug} value={item.slug}>{item.title}</option>)}</select></label>
      {[['headline','Headline'],['description','Description'],['priority','Priority'],['paths','Eligible URLs (comma separated, blank means all eligible pages)']].map(([key,label]) => <label key={key}>{label}<input value={Array.isArray(campaign[key])?campaign[key].join(', '):campaign[key] ?? ''} onChange={(event) => patch(key,event.target.value)} /></label>)}
      {['starts_at','ends_at'].map((key) => <label key={key}>{key==='starts_at'?'Starts (UTC)':'Ends (UTC)'}<input type="datetime-local" value={localDate(campaign[key])} onChange={(event) => patch(key,event.target.value?`${event.target.value}Z`:null)} /></label>)}<label>Audience<select value={campaign.audience} onChange={(event) => patch('audience',event.target.value)}><option value="all">All eligible visitors</option><option value="guests">Guests</option><option value="members">Members without access</option></select></label></div>
      <label className="edu-checkbox"><input type="checkbox" checked={Boolean(campaign.enabled)} onChange={(event) => patch('enabled',event.target.checked)} />Enabled</label>
      <p className="settings-note">Banners only appear for products that are published and can be bought or read in this environment.</p>
      <p className="edu-promo"><strong>{campaign.headline || 'Banner preview'}</strong> {campaign.description} {data.products.filter((item) => item.slug===campaign.product && item.amount).map((item) => <span key={item.slug}>{priceLabel(item.amount,item.currency)} — Buy now</span>)}</p><div className="edu-actions"><button className="edu-button" disabled={status.busy}>Save banner</button></div>{status.action==='campaign' && <SaveStatus status={status} />}</form>
  </div>;
}

const sectionTitles={Products:'Products and Education','Membership plans':'Membership plans','Complimentary access':'Complimentary access',Promotions:'Promotions and banners',Navigation:'Website navigation'};

/**
 * Products, plans, complimentary access, promotions and navigation. After
 * every save the settings are reloaded from the server and the same record
 * stays selected, with the result shown right next to the button pressed.
 */
export function AdminEducation({section='Products',readinessFilter=''}) {
  const [settings,setSettings]=useState({data:null,error:''});
  const [status,setStatus]=useState({busy:false,action:'',text:'',tone:''});
  const reload=useCallback(async () => {
    const data=await educationRequest(`${root}/settings`);
    setSettings({data,error:''});
    return data;
  },[]);
  useEffect(() => {
    let active=true;
    educationRequest(`${root}/settings`).then((data) => { if (active) setSettings({data,error:''}); }).catch((error) => { if (active) setSettings({data:null,error:error.message}); });
    return () => { active=false; };
  },[]);
  const uploadPdf=async (fields) => {
    const file=fields.get('file');
    if (!file?.size || file.size>pdfUploadLimit) throw new Error('Choose a PDF no larger than 50 MB.');
    const {id}=await educationRequest(`${root}/pdf-start`,{
      slug:fields.get('slug'),edition:fields.get('edition'),changes:fields.get('changes'),size:file.size
    });
    for (let offset=0;offset<file.size;offset+=pdfPartSize) {
      const end=Math.min(file.size,offset+pdfPartSize);
      const path=`${root}/pdf-part?id=${id}&part=${offset/pdfPartSize}`;
      const part=file.slice(offset,end,'application/octet-stream');
      try {
        await educationRequest(path,part);
      } catch (error) {
        if (!(error instanceof TypeError)) throw error;
        await educationRequest(path,part);
      }
      const progress=Math.floor(100*end/file.size);
      setStatus({busy:true,action:'pdf-upload',text:`Uploading PDF… ${progress}%`,tone:'blue',progress});
    }
    setStatus({busy:true,action:'pdf-upload',text:'Validating PDF and preparing the edition…',tone:'blue',progress:100});
    return educationRequest(`${root}/pdf-finish?id=${id}`,{});
  };
  const save=async (action,body,done='Saved.') => {
    if (status.busy) return null;
    setStatus({busy:true,action,text:action==='pdf-upload'?'Starting private upload…':'Saving…',tone:'blue'});
    try {
      const result=action==='pdf-upload'?await uploadPdf(body):await educationRequest(`${root}/${action}`,body);
      const fresh=await reload();
      setStatus({busy:false,action,text:result.steps?`Done: ${result.steps.join(' · ')}.`:`${done}${coverNotes[result.cover]?` ${coverNotes[result.cover]}`:''} Saved at ${new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Europe/London'})}.`,tone:result.cover==='failed'?'amber':'green'});
      return fresh;
    } catch (failure) {
      setStatus({busy:false,action,text:failure instanceof TypeError?'Connection interrupted. Check Edition history before retrying the upload.':failure.message,tone:'red'});
      return null;
    }
  };
  const current=settings.data;
  const Editor={Products:ProductEditor,'Membership plans':PlanEditor,'Complimentary access':AccessEditor,Promotions:PromotionEditor,Navigation:NavigationEditor}[section] || ProductEditor;
  return <section className="edu-admin"><h2>{sectionTitles[section] || section}</h2>
    {settings.error && <p className="onboarding-error" role="alert">{settings.error}</p>}
    {current && !current.live && <p className="admin-banner is-blue">This is a test environment. Prices and Stripe IDs here are sandbox values and never affect the live site.</p>}
    {!current?(!settings.error && <p>Loading…</p>):<Editor data={current} save={save} status={status} readinessFilter={readinessFilter} />}</section>;
}

const orderStates={paid:'Paid',pending:'Pending',failed:'Failed',expired:'Expired',refunded:'Refunded',partially_refunded:'Partly refunded',disputed:'Disputed'};
const orderTone={paid:'green',pending:'blue',failed:'red',expired:'grey',refunded:'grey',partially_refunded:'amber',disputed:'red'};
const cleanFilters=(filters) => Object.fromEntries(Object.entries(filters).filter(([,value]) => value));
const queryOf=(filters,page) => new URLSearchParams({...cleanFilters(filters),page:String(page)}).toString();

// One-off purchases (guides). Membership subscriptions are listed separately.
export function AdminEducationSales({initialFilters={},onOpenMember}) {
  const [filters,setFilters]=useState({search:'',product:'',from:'',to:'',status:'',fulfilment:'',...cleanFilters(initialFilters)});
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [message,setMessage]=useState({text:'',tone:''});
  const [confirm,setConfirm]=useState(null);
  const [busy,setBusy]=useState(false);
  const query=queryOf(filters,page);
  const {data,error}=useEducation(`${root}/sales?${query}&revision=${revision}`);
  const run=async (path,body,doing,done) => {
    setBusy(true);setMessage({text:doing,tone:'blue'});
    try {await educationRequest(path,body);setMessage({text:done,tone:'green'});setRevision((value) => value+1);}
    catch (failure) {setMessage({text:failure.message,tone:'red'});}
    finally {setBusy(false);setConfirm(null);}
  };
  const field=(key) => ({value:filters[key],onChange:(event) => {setFilters((old) => ({...old,[key]:event.target.value}));setPage(1);}});
  return <section className="edu-admin"><h2>Orders and sales</h2><p>{data?(data.live?'Live payments':'Test payment records (sandbox)'):''} · One-off purchases only (for example the £4.99 Complete Guide). Membership subscriptions are under Subscriptions. Sales are confirmed order totals; net sales subtract recorded refunds, not Stripe fees, tax or payouts. Free and complimentary counts are grants, not sales.</p>
    <form className="edu-filters" onSubmit={(event) => event.preventDefault()}><label>Member or order<input {...field('search')} /></label><label>Product slug<input {...field('product')} /></label><label>From<input type="date" {...field('from')} /></label><label>Through<input type="date" {...field('to')} /></label><label>Payment status<select {...field('status')}><option value="">All</option>{Object.entries(orderStates).map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label><label>Library access<select {...field('fulfilment')}><option value="">All</option><option value="fulfilled">Access active</option><option value="unfulfilled">Access not active</option></select></label><a className="edu-button secondary" href={`${root}/export?${new URLSearchParams(cleanFilters(filters))}`}>Export CSV (all matching)</a></form>
    <SaveStatus status={message} />{error && <p className="onboarding-error" role="alert">{error}</p>}
    {!data && !error && <p>Loading orders…</p>}
    {data && <><p>Free resources obtained: {data.grants.free} · Complimentary access grants: {data.grants.complimentary}</p>{data.totals.map((item) => <article className="edu-panel" key={`${item.product}-${item.currency}`}><strong>{item.title}</strong><p>{item.completed} paid orders · Sales {priceLabel(item.sales,item.currency)} · Discounts {priceLabel(item.discounts,item.currency)} · Refunds {priceLabel(item.refunds,item.currency)} · Net {priceLabel(item.sales-item.refunds,item.currency)} · {item.pending} pending · {item.failed} failed · {item.disputed} disputed</p></article>)}
    {!data.rows.length && <p className="admin-empty-state">No orders match these filters.</p>}{data.rows.map((order) => <article className="edu-panel" key={order.id}><strong>{order.title} · <StatusPill tone={orderTone[order.state] || 'grey'}>{orderStates[order.state] || order.state}</StatusPill> · {priceLabel(order.amount,order.currency)}</strong><p className="admin-wrap">{onOpenMember && order.user_id?<button className="text-button" type="button" onClick={() => onOpenMember(order.user_id)}>{order.display_name || 'Member'}</button>:order.display_name} · {order.account_email} · {dateLabel(order.created_at)} · {order.fulfilled?'Library access active':'Library access not active'}</p><p className="admin-wrap">Order {order.id}{order.payment_intent && <> · <a href={`https://dashboard.stripe.com/${data.live?'':'test/'}payments/${order.payment_intent}`} target="_blank" rel="noreferrer">Open in Stripe</a></>}</p><div className="edu-actions"><button type="button" disabled={busy} onClick={() => run('/api/education-payments/reconcile',{id:order.id},'Checking the payment with Stripe…','Order checked with Stripe.')}>Reconcile with Stripe</button>{['paid','partially_refunded'].includes(order.state) && <button type="button" className="danger" disabled={busy} onClick={() => setConfirm(order)}>Refund in full…</button>}</div></article>)}
    <Pager page={data.page} pages={data.pages} total={data.total} noun="orders" onPage={setPage} busy={busy} /></>}
    {confirm && <ConfirmDialog title="Refund this order in full?" confirmLabel={`Refund ${priceLabel(confirm.amount-confirm.refunded,confirm.currency)}`} danger busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => run('/api/education-payments/refund',{id:confirm.id},'Requesting the refund from Stripe…','Refund requested. Access updates when Stripe confirms it.')}>
      <p>{confirm.title} for {confirm.display_name || 'this member'}. The money is returned through Stripe and library access from this order is withdrawn. This cannot be undone.</p>
    </ConfirmDialog>}
  </section>;
}

const stateNames={active:'Active',trialing:'Trial',past_due:'Past due',unpaid:'Unpaid',canceled:'Cancelled',incomplete:'Incomplete',incomplete_expired:'Incomplete (expired)',paused:'Paused',pending:'Checkout started',expired:'Expired'};
const stateTone={active:'green',trialing:'green',past_due:'red',unpaid:'red',canceled:'grey',incomplete:'amber',incomplete_expired:'grey',paused:'amber',pending:'blue',expired:'grey'};

// Paid memberships (recurring). The status shown is the one Stripe reported.
export function AdminSubscriptions({initialFilters={},onOpenMember}) {
  const [filters,setFilters]=useState({search:'',status:'',...cleanFilters(initialFilters)});
  const [page,setPage]=useState(1);
  const [revision,setRevision]=useState(0);
  const [message,setMessage]=useState({text:'',tone:''});
  const [confirm,setConfirm]=useState(null);
  const [busy,setBusy]=useState(false);
  const {data,error}=useEducation(`${root}/subscriptions?${queryOf(filters,page)}&revision=${revision}`);
  const act=async (action,body,done) => {
    setBusy(true);setMessage({text:'Contacting Stripe…',tone:'blue'});
    try {await educationRequest(`${root}/${action}`,body);setMessage({text:done,tone:'green'});setRevision((value) => value+1);}
    catch (failure) {setMessage({text:failure.message,tone:'red'});}
    finally {setBusy(false);setConfirm(null);}
  };
  const field=(key) => ({value:filters[key],onChange:(event) => {setFilters((old) => ({...old,[key]:event.target.value}));setPage(1);}});
  const stripeBase=`https://dashboard.stripe.com/${data?.live?'':'test/'}`;
  return <section className="edu-admin"><h2>Subscriptions</h2><p>{data?(data.live?'Live subscriptions':'Test (sandbox) subscription records'):''} · Recurring memberships only (for example the £4.99 monthly membership). Monthly recurring is the sum of active plans not set to cancel. Collected and refunded are invoice totals, not Stripe fees or payouts.</p>
    <form className="edu-filters" onSubmit={(event) => event.preventDefault()}><label>Member, subscription or Stripe ID<input {...field('search')} /></label><label>Status<select {...field('status')}><option value="">All</option><option value="paid">Has paid access (active, trial, past due)</option><option value="problem">Payment problem (past due, unpaid, incomplete)</option>{Object.entries(stateNames).map(([value,label]) => <option key={value} value={value}>Only: {label}</option>)}</select></label></form>
    <SaveStatus status={message} />{error && <p className="onboarding-error" role="alert">{error}</p>}
    {!data && !error && <p>Loading subscriptions…</p>}
    {data && <>{data.totals.map((item) => <article className="edu-panel" key={`${item.name}-${item.currency}`}><strong>{item.name}</strong><p>{item.active} active · {item.cancelling} cancelling at period end · {item.past_due} past due · {item.cancelled} cancelled · Monthly recurring {priceLabel(item.monthly_recurring,item.currency)} · Collected {priceLabel(item.collected,item.currency)} · Refunded {priceLabel(item.refunded,item.currency)}</p></article>)}
      {!data.rows.length && <p className="admin-empty-state">No subscriptions match these filters.</p>}
      {data.rows.map((row) => <article className="edu-panel" key={row.id}><strong>{row.name} · <StatusPill tone={stateTone[row.status] || 'grey'}>{stateNames[row.status] || row.status}</StatusPill>{row.cancel_at_period_end && row.status!=='canceled' ? ' · cancels at period end' : ''} · {priceLabel(row.amount,row.currency)} per {row.billing_interval}</strong>
        <p className="admin-wrap">{onOpenMember && row.user_id?<button className="text-button" type="button" onClick={() => onOpenMember(row.user_id)}>{row.display_name || 'Member'}</button>:(row.display_name || 'Unknown member')} · {row.account_email || '—'} · Started {dateLabel(row.started_at || row.created_at)}{row.current_period_end && ` · Period ends ${dateLabel(row.current_period_end)}`}{row.ended_at && ` · Ended ${dateLabel(row.ended_at)}`}</p>
        <p className="admin-wrap">Subscription {row.id}{row.stripe_subscription && <> · <a href={`${stripeBase}subscriptions/${row.stripe_subscription}`} target="_blank" rel="noreferrer">Open in Stripe</a></>}</p>
        {row.invoices.length>0 && <ul>{row.invoices.map((invoice) => <li key={invoice.id}>{invoice.number || invoice.id} · {invoice.status} · {priceLabel(invoice.amount_paid,invoice.currency)}{invoice.amount_refunded>0 && ` · refunded ${priceLabel(invoice.amount_refunded,invoice.currency)}`} · {dateLabel(invoice.paid_at)} {invoice.payment_intent && invoice.amount_paid>invoice.amount_refunded && <button type="button" className="danger" disabled={busy} onClick={() => setConfirm({title:'Refund this invoice?',label:`Refund ${priceLabel(invoice.amount_paid-invoice.amount_refunded,invoice.currency)}`,text:'The money is returned through Stripe. This does not cancel the membership and cannot be undone.',action:'invoice-refund',body:{id:invoice.id},done:'Refund requested.'})}>Refund invoice…</button>}</li>)}</ul>}
        <div className="edu-actions"><button type="button" disabled={busy} onClick={() => act('subscription-sync',{id:row.id},'Subscription checked with Stripe.')}>Reconcile with Stripe</button>
          {['active','trialing','past_due','unpaid','paused','incomplete'].includes(row.status) && row.stripe_subscription && <>{!row.cancel_at_period_end && <button type="button" disabled={busy} onClick={() => setConfirm({title:'Cancel at the end of the period?',label:'Cancel at period end',text:`${row.display_name || 'The member'} keeps access until ${row.current_period_end?dateLabel(row.current_period_end):'the period ends'}, then the membership stops. No refund is made.`,action:'subscription-cancel',body:{id:row.id,immediately:false},done:'Set to cancel at period end.'})}>Cancel at period end…</button>}<button type="button" className="danger" disabled={busy} onClick={() => setConfirm({title:'Cancel immediately?',label:'Cancel now',text:'Included content is withdrawn now. This does not refund any payment and cannot be undone.',action:'subscription-cancel',body:{id:row.id,immediately:true},done:'Cancelled immediately.'})}>Cancel immediately…</button></>}</div>
      </article>)}
      <Pager page={data.page} pages={data.pages} total={data.total} noun="subscriptions" onPage={setPage} busy={busy} /></>}
    {confirm && <ConfirmDialog title={confirm.title} confirmLabel={confirm.label} danger busy={busy} onCancel={() => setConfirm(null)} onConfirm={() => act(confirm.action,confirm.body,confirm.done)}><p>{confirm.text}</p></ConfirmDialog>}
  </section>;
}
