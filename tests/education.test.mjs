import { after,before,test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { TestDatabase, verifyEmail } from './support/database.mjs';
import { PDFDocument } from 'pdf-lib';
import { openPublication,renderPublicationPage } from '../netlify/functions/_shared/publication-render.mjs';

const origin='https://education.test';
const first={sub:randomUUID(),email:'first@education.test',app_metadata:{roles:['member']}};
const second={sub:randomUUID(),email:'second@education.test',app_metadata:{roles:['member','admin']}};
const admin={sub:randomUUID(),email:'admin@education.test',app_metadata:{roles:['member','admin']}};
let database;
let education;
let adminEducation;
let barcodeGuide;
let store;

function call(handler,user,path,body,requestOrigin=origin,context) {
  globalThis.netlifyIdentityContext=user?{user}:undefined;
  return handler(new Request(`${origin}${path}`,{headers:{origin:requestOrigin},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})}),context);
}

before(async () => {
  delete process.env.RESEND_API_KEY;
  database=new TestDatabase();
  const url=await database.start();
  await database.applyMigrations(fileURLToPath(new URL('../netlify/database/migrations',import.meta.url)));
  process.env.NETLIFY_DB_URL=url;
  delete process.env.NETLIFY_DATABASE_URL;
  education=(await import('../netlify/functions/education.mjs')).default;
  adminEducation=(await import('../netlify/functions/admin-education.mjs')).default;
  barcodeGuide=(await import('../netlify/functions/barcode-guide.mjs')).default;
  store=await import('../netlify/functions/_shared/education.mjs');
  await store.query('INSERT INTO profiles(id,display_name) VALUES($1,$2),($3,$4)',[first.sub,'First Reader',second.sub,'Second Reader']);
  await store.query('INSERT INTO member_admins(email,added_by) VALUES($1,$2)',[admin.email,'test']);
  for (const person of [admin,first,second]) await verifyEmail(store, person);
});

after(async () => {delete globalThis.netlifyIdentityContext;await database?.stop();});

test('the catalogue does not grant ownership and does not leak a draft or its asset key',async () => {
  const response=await call(education,null,'/api/education/catalogue',undefined,origin,{deploy:{context:'production'}});
  assert.equal(response.status,200);
  const {products}=await response.json();
  assert.deepEqual(products.map((product) => product.slug),[store.FREE_GUIDE]);
  assert.equal('asset_key' in products[0],false);
  assert.equal((await call(education,null,`/api/education/publication/${store.PAID_GUIDE}/page?page=1`)).status,401);
  assert.equal((await call(education,first,`/api/education/publication/${store.FREE_GUIDE}/reader`)).status,403);
  assert.equal((await call(adminEducation,second,'/api/admin/education/settings')).status,403);
  assert.equal((await call(adminEducation,admin,'/api/admin/education/settings')).status,200);
});

test('publishing the guide with a sandbox price is restricted to authorised preview admins',async () => {
  const path='/api/admin/education/publish-guide-sandbox';
  const preview={deploy:{context:'deploy-preview'}};
  assert.equal((await call(adminEducation,null,path,{},origin,preview)).status,401);
  assert.equal((await call(adminEducation,second,path,{},origin,preview)).status,403);
  assert.equal((await call(adminEducation,admin,path,{},'https://other.test',preview)).status,403);
  assert.equal((await call(adminEducation,admin,path,{},origin,{deploy:{context:'production'}})).status,409);
  const previous=process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  try { assert.equal((await call(adminEducation,admin,path,{},origin,preview)).status,409); }
  finally { if (previous!==undefined) process.env.STRIPE_SECRET_KEY=previous; }
});

test('sandbox guide setup creates a one-off £4.99 price once and rejects a mismatched price',async () => {
  const {prepareGuideSandboxPrice}=await import('../netlify/functions/_shared/education-payment.mjs');
  let product;
  let creations=0;
  let amount=499;
  const stripe={
    products:{
      retrieve:async () => {
        if (!product) throw Object.assign(new Error('Not found'),{code:'resource_missing'});
        return product;
      },
      create:async (input,options) => {
        creations+=1;
        assert.deepEqual(input.default_price_data,{unit_amount:499,currency:'gbp'});
        assert.ok(options.idempotencyKey);
        assert.equal(input.tax_code,'txcd_10302001');
        product={id:input.id,default_price:'price_test_guide',active:true,livemode:false,tax_code:input.tax_code};
        return product;
      },
    },
    prices:{retrieve:async () => ({unit_amount:amount,currency:'gbp',type:'one_time',billing_scheme:'per_unit',active:true,product,livemode:false})},
  };
  const firstPrice=await prepareGuideSandboxPrice(stripe,'Complete Guide');
  assert.equal(firstPrice.stripe_price,'price_test_guide');
  assert.deepEqual(await prepareGuideSandboxPrice(stripe,'Complete Guide'),firstPrice);
  assert.equal(creations,1);
  amount=599;
  await assert.rejects(prepareGuideSandboxPrice(stripe,'Complete Guide'),/does not match/);
  assert.equal(creations,1);
});

test('deploy preview shows the draft customer listing without granting access or enabling checkout',async () => {
  const context={deploy:{context:'deploy-preview'}};
  const catalogue='/api/education/catalogue';
  const detail=`${catalogue}/${store.PAID_GUIDE}`;
  const preview=(user,path) => call(education,user,path,undefined,origin,context);
  const {products}=await (await preview(null,catalogue)).json();
  assert.deepEqual(new Set(products.map((product) => product.slug)),new Set([store.FREE_GUIDE,store.PAID_GUIDE,'food-intelligence-beyond-the-label']));
  const [guide]=(await (await preview(null,detail)).json()).products;
  assert.equal(guide.amount,499);
  assert.equal(guide.currency,'gbp');
  assert.equal(guide.preview_only,true);
  assert.equal(guide.payment_configured,false);
  assert.equal(guide.has_sample,false);
  assert.equal('asset_key' in guide,false);
  assert.equal((await preview(null,`${detail}/sample`)).status,404);
  assert.equal((await preview(first,`/api/education/publication/${store.PAID_GUIDE}/reader`)).status,403);
  assert.deepEqual((await (await call(education,null,`${detail}?preview=1`,undefined,origin,{deploy:{context:'production'}})).json()).products,[]);
});

test('the original guide endpoint adds only the signed-in participant to the library',async () => {
  await store.query(`INSERT INTO challenge_participants(user_id,challenge_id) VALUES($1,'barcode-30')`,[first.sub]);
  const download=await call(barcodeGuide,first,'/api/barcode-challenge/guide');
  assert.equal(download.status,200);
  assert.equal(download.headers.get('content-type'),'application/pdf');
  const {items}=await (await call(education,first,'/api/education/library')).json();
  assert.equal(items[0].slug,store.FREE_GUIDE);
  assert.deepEqual(items[0].list[0].sources,['free']);
  const other=await (await call(education,second,'/api/education/library')).json();
  assert.deepEqual(other.items,[]);
});

test('hidden products retain active access; complimentary revocation and download denial are source scoped',async () => {
  const [version]=await store.query('SELECT id FROM education_versions WHERE product=$1',[store.PAID_GUIDE]);
  const complimentary=await call(adminEducation,admin,'/api/admin/education/grant',{member:first.sub,product:store.PAID_GUIDE,reason:'Test grant'});
  assert.equal(complimentary.status,200);
  await store.transaction((execute) => store.grant(execute,{userId:first.sub,product:store.PAID_GUIDE,source:'purchase',sourceRef:'test-order',version:version.id}));
  await store.query(`UPDATE education_products SET status='archived' WHERE slug=$1`,[store.PAID_GUIDE]);
  const [entry]=await store.query(`SELECT id FROM education_entitlements WHERE user_id=$1 AND product=$2 AND source='complimentary'`,[first.sub,store.PAID_GUIDE]);
  assert.equal((await call(adminEducation,admin,'/api/admin/education/revoke',{id:entry.id})).status,200);
  const {items}=await (await call(education,first,'/api/education/library')).json();
  const paid=items.find((item) => item.slug===store.PAID_GUIDE);
  assert.deepEqual(paid.list[0].sources,['purchase']);
  assert.equal((await call(education,first,`/api/education/publication/${store.PAID_GUIDE}/download`)).status,403);
});

test('an admin can grant any publication with a released edition, whatever its flags or status',async () => {
  const slug='grant-any-draft';
  const member={sub:randomUUID(),email:'grants@education.test',app_metadata:{roles:['member']}};
  await store.query('INSERT INTO profiles(id,display_name) VALUES($1,$2)',[member.sub,'Grant Reader']);
  await store.query(`INSERT INTO education_products(slug,category,title,author,summary,description,price_type) VALUES($1,'guides','Any guide','Team','Summary','','paid')`,[slug]);
  const give=(product,person=admin,to=member.sub) => call(adminEducation,person,'/api/admin/education/grant',{member:to,product,reason:'Owner gift'});
  const listed=async () => (await (await call(education,member,'/api/education/library')).json()).items.map((item) => item.slug).sort();

  const early=await give(slug);
  assert.equal(early.status,409);
  assert.match((await early.json()).error,/no released edition/);
  await store.query(`INSERT INTO education_versions(product,edition,asset_key,page_count) VALUES($1,'1','test-asset',1)`,[slug]);
  assert.equal((await give(slug)).status,409,'an unreleased edition is never granted');
  await store.query('UPDATE education_versions SET published_at=now() WHERE product=$1',[slug]);
  const {versions}=await (await call(adminEducation,admin,'/api/admin/education/settings')).json();
  assert.equal(versions.find((item) => item.product===slug).released,true);

  assert.equal((await give(slug,second)).status,403);
  assert.equal((await give(slug,admin,'nobody')).status,404);
  assert.equal((await give(slug)).status,200);
  assert.equal((await give(store.FREE_GUIDE)).status,200);
  assert.deepEqual(await listed(),[store.FREE_GUIDE,slug].sort());

  const [entry]=await store.query('SELECT id FROM education_entitlements WHERE user_id=$1 AND product=$2',[member.sub,slug]);
  assert.equal((await call(adminEducation,admin,'/api/admin/education/revoke',{id:entry.id})).status,200);
  assert.deepEqual(await listed(),[store.FREE_GUIDE]);
});

test('reader notes, bookmarks and reading position stay private and cross-origin writes are refused',async () => {
  const {withMemberAccess}=await import('../netlify/functions/_shared/member-access.mjs');
  const [version]=await store.query('SELECT id FROM education_versions WHERE product=$1',[store.FREE_GUIDE]);
  await store.transaction((execute) => store.grant(execute,{userId:second.sub,product:store.FREE_GUIDE,source:'free',sourceRef:'test-reader',version:version.id}));
  const base=`/api/education/publication/${store.FREE_GUIDE}`;
  assert.equal((await call(education,second,`${base}/reader`)).status,403,'a stored free grant is not enough without taking part');
  await store.query(`INSERT INTO challenge_participants(user_id,challenge_id) VALUES($1,'barcode-30')`,[second.sub]);
  assert.equal((await call(education,first,`${base}/save?page=2`,{note:'My private note',bookmarked:true})).status,200);
  assert.equal((await call(education,first,`${base}/save?page=2`,{})).status,200);
  assert.equal((await call(education,first,`${base}/save?page=2`,{note:'cross-site'},'https://other.test')).status,403);
  const own=await (await call(education,first,`${base}/reader`)).json();
  const other=await (await call(education,second,`${base}/reader`)).json();
  assert.equal(own.state.page,2);
  assert.deepEqual(own.marks,[{page:2,note:'My private note',bookmarked:true}]);
  assert.deepEqual(other.marks,[]);
  assert.deepEqual(await withMemberAccess(second.sub,(query) => query('SELECT note FROM education_reader_marks')),[]);
  const page=await call(education,first,`${base}/page?page=1`);
  assert.match(page.headers.get('cache-control'),/private, no-store/);
  assert.match(page.headers.get('x-robots-tag'),/noindex/);
  assert.ok((await page.json()).image.startsWith('iVBOR'));
});

test('a rendered page embeds its watermark in the image and only exposes text for that page',async () => {
  const document=await PDFDocument.create();
  document.addPage().drawText('First page content');
  document.addPage().drawText('Second page content');
  const reader=await openPublication(await document.save());
  try {
    const [plain,marked]=await Promise.all([renderPublicationPage(reader,1),renderPublicationPage(reader,1,'test-licence')]);
    assert.notEqual(plain.image,marked.image);
    assert.match(marked.text,/First page content/);
    assert.doesNotMatch(marked.text,/Second page content/);
  } finally {await reader.loadingTask.destroy();}
});

test('verified delayed, duplicate and refunded payments leave an independent grant intact',async () => {
  const {reconcileVerifiedPayment}=await import('../netlify/functions/_shared/education-payment.mjs');
  const product=store.PAID_GUIDE;
  const [{id:version}]=await store.query('SELECT id FROM education_versions WHERE product=$1',[product]);
  const priceId='price_simulated_complete_guide';
  const [{id:price}]=await store.query('UPDATE education_prices SET stripe_price=$2 WHERE product=$1 RETURNING id',[product,priceId]);
  await store.query('UPDATE profiles SET account_email=$2 WHERE id=$1',[second.sub,second.email]);
  const [{id:order}]=await store.query('INSERT INTO education_orders(user_id) VALUES($1) RETURNING id',[second.sub]);
  await store.query(`INSERT INTO education_order_items(order_id,product,version_id,price_id,title,terms,amount,currency) VALUES($1,$2,$3,$4,'Complete Guide','Test terms',499,'gbp')`,[order,product,version,price]);
  const session={id:'cs_simulated',metadata:{education_order:order},client_reference_id:order,mode:'payment',livemode:false,amount_total:499,currency:'gbp',status:'complete',payment_status:'unpaid',line_items:{data:[{quantity:1,price:{id:priceId}}]},payment_intent:{id:'pi_simulated',status:'processing',latest_charge:null}};
  const stripe={checkout:{sessions:{retrieve:async () => structuredClone(session)}}};
  const reconcile=(id,type) => reconcileVerifiedPayment(stripe,false,order,session.id,{id,type});
  const count=async (table,clause,parameters) => (await store.query(`SELECT count(*)::int AS count FROM ${table} WHERE ${clause}`,parameters))[0].count;
  await reconcile('evt_unpaid','checkout.session.completed');
  assert.equal(await count('education_entitlements','source_ref=$1',[order]),0);
  session.payment_intent.status='succeeded';
  session.payment_intent.latest_charge={id:'ch_simulated',amount_refunded:0};
  session.payment_status='paid';
  await Promise.all([reconcile('evt_paid','checkout.session.async_payment_succeeded'),reconcile('evt_paid','checkout.session.async_payment_succeeded')]);
  assert.equal(await count('education_entitlements','source_ref=$1 AND revoked_at IS NULL',[order]),1);
  assert.equal(await count('email_outbox','idempotency_key=$1',[`education_purchase:${order}`]),1);
  await store.transaction((execute) => store.grant(execute,{userId:second.sub,product,source:'complimentary',sourceRef:'refund-test-comp',version}));
  session.payment_intent.latest_charge.amount_refunded=499;
  await reconcile('evt_refund','charge.refunded');
  assert.equal(await count('education_entitlements','source_ref=$1 AND revoked_at IS NULL',[order]),0);
  assert.equal(await count('email_outbox','idempotency_key=$1',[`education_refund:${order}`]),1);
  const {items}=await (await call(education,second,'/api/education/library')).json();
  assert.deepEqual(items.find((item) => item.slug===product).list[0].sources,['complimentary']);
  const sales=await call(adminEducation,admin,'/api/admin/education/sales?status=refunded');
  assert.equal(sales.status,200);
  assert.equal((await sales.json()).totals[0].refunds,499);
});
