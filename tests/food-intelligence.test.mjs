import { pdfPartSize, pdfUploadLimit } from '../utils/publication-upload.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setEnvironmentContext } from '@netlify/blobs';
import { BlobsServer } from '@netlify/blobs/server';
import { PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { TestDatabase, verifyEmail } from './support/database.mjs';
import { FOOD_GUIDE,foodPrice } from '../netlify/functions/_shared/food-intelligence-price.mjs';

test('one-off guide setup reuses a verified product and price and declines ambiguous matches',async()=>{
  const title='Food Intelligence test';
  let product;
  const prices=[];
  const mock={
    products:{
      retrieve:async()=>{if(product) return product; throw Object.assign(new Error('Absent'),{code:'resource_missing'});},
      list:async function*(){},
      create:async(input,options)=>{
        assert.ok(options.idempotencyKey);
        assert.equal(input.tax_code,'txcd_10302001');
        return product={...input,active:true,livemode:false};
      }
    },
    prices:{
      list:async function*(){yield* prices;},
      create:async(input,options)=>{
        assert.equal(input.recurring,undefined);
        assert.equal(input.currency,'gbp');
        assert.ok(options.idempotencyKey);
        const row={...input,id:'price_test_'+prices.length,type:'one_time',billing_scheme:'per_unit',active:true,livemode:false};
        prices.push(row); return row;
      }
    }
  };
  const first=await foodPrice(mock,title,999,false);
  assert.deepEqual(await foodPrice(mock,title,999,false),first);
  assert.equal(prices.length,1);
  await assert.rejects(foodPrice(mock,title,999,true));
  await assert.rejects(foodPrice(mock,title,0,false));
  const changed=await foodPrice(mock,title,1199,false);
  assert.equal(changed.product,first.product);
  assert.notEqual(changed.price,first.price);
  product=null;
  mock.products.list=async function*(){yield {name:title};};
  await assert.rejects(foodPrice(mock,title,999,false));
});

async function testDocument(){
  // Optional local verification using the private edition supplied outside this repository.
  if(process.env.FOOD_GUIDE_TEST_PDF) return readFile(process.env.FOOD_GUIDE_TEST_PDF);
  const pdf=await PDFDocument.create();
  const page=pdf.addPage();
  page.drawText('Guide preview');
  const last=pdf.addPage();
  last.drawText('Last page');
  const link=pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[20,400,200,440],Dest:[last.ref,PDFName.of('Fit')]});
  const external=pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[20,330,200,370],A:{S:'URI',URI:PDFString.of('https://example.com/guide')}});
  page.node.set(PDFName.of('Annots'),pdf.context.obj([pdf.context.register(link),pdf.context.register(external)]));
  return pdf.save();
}

test('private upload, preview, verified purchase, library, page links, refund and member isolation',async(t)=>{
  delete process.env.RESEND_API_KEY;
  delete process.env.STRIPE_SECRET_KEY;
  delete process.env.STRIPE_WEBHOOK_SECRET;
  const dir=await mkdtemp(join(tmpdir(),'guide-test-'));
  const token=randomUUID();
  const blobs=new BlobsServer({directory:dir,token,logger:()=>{}});
  const db=new TestDatabase();
  t.after(async()=>{
    delete globalThis.netlifyIdentityContext;
    await db.stop();await blobs.stop();await rm(dir,{recursive:true,force:true});
  });
  const {port}=await blobs.start();
  const apiURL='http://127.0.0.1:'+port;
  setEnvironmentContext({apiURL,edgeURL:apiURL,uncachedEdgeURL:apiURL,siteID:randomUUID(),token});
  process.env.NETLIFY_DB_URL=await db.start();
  delete process.env.NETLIFY_DATABASE_URL;
  await db.applyMigrations(fileURLToPath(new URL('../netlify/database/migrations',import.meta.url)));
  const {query}=await import('../netlify/functions/_shared/education.mjs');
  const education=(await import('../netlify/functions/education.mjs')).default;
  const manage=(await import('../netlify/functions/admin-education.mjs')).default;
  const {reconcileVerifiedPayment}=await import('../netlify/functions/_shared/education-payment.mjs');
  const origin='https://library.test';
  const account=(name,role='member')=>({sub:randomUUID(),email:name+'@library.test',app_metadata:{roles:[role]}});
  const admin=account('staff','admin'), member=account('first'), other=account('other');
  for(const person of [admin,member,other]) await verifyEmail({query:async(sql,values)=>query(sql,values)},person);
  await query('INSERT INTO member_admins(email,added_by) VALUES($1,$2)',[admin.email,'test']);
  const call=async(user,path,body,requestOrigin=origin,context='dev')=>{
    globalThis.netlifyIdentityContext=user?{user}:undefined;
    const handler=path.startsWith('/api/admin/')?manage:education;
    const options={headers:{origin:requestOrigin}};
    if(body) Object.assign(options,{method:'POST',body:body instanceof FormData || body instanceof Blob?body:JSON.stringify(body)});
    return handler(new Request(origin+path,options),{deploy:{context}});
  };
  const setup='/api/admin/education/link-food-guide-price';
  assert.equal((await call(null,setup,{})).status,401);
  assert.equal((await call(member,setup,{})).status,403);
  assert.equal((await call(admin,setup,{},'https://wrong.test')).status,403);
  assert.equal((await call(admin,setup,{})).status,409);
  const [draft]=await query('SELECT * FROM education_products WHERE slug=$1',[FOOD_GUIDE]);
  assert.equal(draft.status,'draft');assert.equal(draft.price_type,'paid');
  assert.ok(draft.online && draft.watermark && !draft.downloadable && !draft.printable);
  assert.equal((await query('SELECT * FROM education_membership_benefits WHERE product=$1',[FOOD_GUIDE])).length,0);
  const prices=await query('SELECT * FROM education_prices WHERE product=$1 ORDER BY livemode',[FOOD_GUIDE]);
  assert.deepEqual(prices.map(row=>row.livemode),[false,true]);
  assert.ok(prices.every(row=>row.amount===999 && row.active && row.currency==='gbp' && !row.stripe_product && !row.stripe_price));
  const base='/api/education/publication/'+FOOD_GUIDE;
  const form=new FormData();
  form.set('slug',FOOD_GUIDE);form.set('kind','publication');form.set('edition','1.1');
  const bytes=await testDocument();
  form.set('file',new Blob([bytes],{type:'application/pdf'}),'private-guide.pdf');
  assert.equal((await call(member,'/api/admin/education/upload',form)).status,403);
  const coverPath='/api/education/catalogue/'+FOOD_GUIDE+'/cover';
  const coverKey=async()=>(await query('SELECT cover_key FROM education_products WHERE slug=$1',[FOOD_GUIDE]))[0].cover_key;
  const upload=async(fields)=>{
    const entry=new FormData();
    for(const [key,value] of Object.entries({slug:FOOD_GUIDE,...fields})) entry.set(key,value);
    const response=await call(admin,'/api/admin/education/upload',entry);
    return {status:response.status,body:await response.json()};
  };
  assert.equal(await coverKey(),null);
  const uploaded=await call(admin,'/api/admin/education/upload',form);
  assert.equal(uploaded.status,200);
  assert.deepEqual(await uploaded.json(),{ok:true,cover:'created'});
  const automatic=await coverKey();
  assert.match(automatic,/^art\/food-intelligence-beyond-the-label\/auto-.+\.png$/);
  const shown=await call(null,coverPath);
  assert.equal(shown.headers.get('content-type'),'image/png');
  const {openPublication,renderPublicationPage}=await import('../netlify/functions/_shared/publication-render.mjs');
  const source=await openPublication(bytes);
  const unmarked=Buffer.from((await renderPublicationPage(source,1)).image,'base64');
  await source.loadingTask.destroy();
  assert.ok(Buffer.from(await shown.arrayBuffer()).equals(unmarked),'the cover has no watermark or licence strip');
  const hiddenCover=await education(new Request(origin+coverPath),{deploy:{context:'production'}});
  assert.equal(hiddenCover.status,404);
  const [{id:version,page_count}]=await query('SELECT id,page_count FROM education_versions WHERE product=$1',[FOOD_GUIDE]);
  const preview=await (await call(admin,base+'/reader?preview=1')).json();
  assert.equal(preview.pages,page_count);
  const number=process.env.FOOD_GUIDE_TEST_PDF?3:1;
  const pg=base+'/page?page='+number;
  const view=await (await call(admin,pg+'&preview=1')).json();
  assert.ok(view.links.some(link=>link.page>number));
  assert.equal((await call(member,pg+'&preview=1')).status,403);
  assert.equal((await call(member,base+'/download')).status,403);
  const catalogue=await (await call(member,'/api/education/catalogue')).json();
  const card=catalogue.products.find(p=>p.slug===FOOD_GUIDE);
  assert.ok(card.preview_only && !card.payment_configured && card.amount===999 && !card.has_sample);
  const live=await education(new Request(origin+'/api/education/catalogue/'+FOOD_GUIDE),{deploy:{context:'production'}});
  assert.deepEqual((await live.json()).products,[]);
  assert.equal((await call(admin,'/api/admin/education/edition',{id:version})).status,200);
  const asPaid=await call(admin,'/api/admin/education/product',{...draft,price:'9.99'});
  assert.equal(asPaid.status,200);
  const [{id:price,amount}]=await query("UPDATE education_prices SET stripe_price='price_test_guide' WHERE product=$1 AND NOT livemode RETURNING id,amount",[FOOD_GUIDE]);
  assert.equal(amount,999);
  const [{id:order}]=await query('INSERT INTO education_orders(user_id) VALUES($1) RETURNING id',[member.sub]);
  await query(`INSERT INTO education_order_items(order_id,product,version_id,price_id,title,terms,amount,currency)
    VALUES($1,$2,$3,$4,'Guide','Test terms',999,'gbp')`,[order,FOOD_GUIDE,version,price]);
  const session={id:'cs_test',metadata:{education_order:order},client_reference_id:order,mode:'payment',livemode:false,amount_total:999,currency:'gbp',status:'complete',payment_status:'paid',line_items:{data:[{quantity:1,price:{id:'price_test_guide'}}]},payment_intent:{id:'pi_test',status:'succeeded',latest_charge:{id:'ch_test',amount_refunded:0}}};
  const stripe={checkout:{sessions:{retrieve:async()=>structuredClone(session)}}};
  const reconcile=(id,type)=>reconcileVerifiedPayment(stripe,false,order,session.id,{id,type});
  for (let i=0;i<2;i++) await reconcile('evt_test','checkout.session.completed');
  assert.equal((await query("SELECT * FROM education_entitlements WHERE user_id=$1 AND product=$2 AND revoked_at IS NULL",[member.sub,FOOD_GUIDE])).length,1);
  const library=await (await call(member,'/api/education/library')).json();
  assert.ok(library.items.some(item=>item.slug===FOOD_GUIDE));
  assert.equal((await call(member,pg)).status,200);
  assert.equal((await call(member,base+'/download')).status,403);
  assert.equal((await call(other,pg)).status,403);
  // A 3.83 MiB edition fits; anything over 4 MiB is refused.
  const padded=async(size)=>{
    const pdf=await PDFDocument.load(bytes);
    await pdf.attach(randomBytes(size),'padding.bin');
    return new Blob([await pdf.save()],{type:'application/pdf'});
  };
  const large=await padded(Math.ceil(3.83*1024*1024)-bytes.length);
  assert.ok(large.size>4_000_000 && large.size<4*1024*1024);
  assert.deepEqual(await upload({kind:'publication',edition:'size check',file:large}),{status:200,body:{ok:true,cover:'created'}});
  assert.notEqual(await coverKey(),automatic);
  const oversized=await upload({kind:'publication',edition:'too large',file:new Blob([randomBytes(4*1024*1024+1)],{type:'application/pdf'})});
  assert.equal(oversized.status,400);
  const multipart=await padded(49*1024*1024);
  assert.ok(multipart.size>10*1024*1024);
  const begin='/api/admin/education/pdf-start';
  const message={slug:FOOD_GUIDE,edition:'large edition',size:multipart.size};
  assert.equal((await call(member,begin,message)).status,403);
  assert.equal((await call(admin,begin,message,'https://wrong.test')).status,403);
  assert.equal((await call(admin,begin,{...message,size:pdfUploadLimit+1})).status,413);
  const {id}=await (await call(admin,begin,message)).json();
  assert.ok(id);
  const part=(index)=>`/api/admin/education/pdf-part?id=${id}&part=${index}`;
  const finish=`/api/admin/education/pdf-finish?id=${id}`;
  assert.equal((await call(admin,finish,{})).status,409);
  const first=multipart.slice(0,pdfPartSize);
  assert.equal((await call(admin,part(0),first,origin,'production')).status,404);
  assert.equal((await call(admin,part(1),first)).status,409);
  assert.equal((await call(admin,part(0),first.slice(0,10))).status,400);
  for(let offset=0;offset<multipart.size;offset+=pdfPartSize) {
    const index=offset/pdfPartSize;
    assert.equal((await call(admin,part(index),multipart.slice(offset,offset+pdfPartSize))).status,200);
  }
  assert.equal((await call(admin,part(0),first)).status,200);
  const finished=await call(admin,finish,{});
  assert.equal(finished.status,200);
  assert.deepEqual(await finished.json(),{ok:true,cover:'created'});
  assert.equal((await call(admin,finish,{})).status,200);
  const [largeEdition]=await query('SELECT * FROM education_versions WHERE product=$1 AND edition=$2',[FOOD_GUIDE,message.edition]);
  assert.equal(largeEdition.published_at,null);
  const {approvedBytes,publications}=await import('../netlify/functions/_shared/education.mjs');
  assert.ok(Buffer.from(await approvedBytes(largeEdition)).equals(Buffer.from(await multipart.arrayBuffer())));
  assert.equal((await publications().list({prefix:`pending/preview/${id}/`})).blobs.length,0);
  const largeReader=`${base}/reader?preview=1&version=${largeEdition.id}`;
  const largePage=`${pg}&preview=1&version=${largeEdition.id}`;
  assert.equal((await call(admin,largeReader)).status,200);
  assert.equal((await call(null,largePage)).status,401);
  assert.equal((await call(other,largePage)).status,403);
  const rendered=await (await call(admin,largePage)).json();
  assert.ok(rendered.links.some(link=>link.page>number));
  if (!process.env.FOOD_GUIDE_TEST_PDF) assert.ok(rendered.links.some(link=>link.href==='https://example.com/guide'));
  const cover=await call(null,coverPath);
  assert.equal(cover.status,200);
  assert.ok(!Buffer.from(rendered.image,'base64').equals(Buffer.from(await cover.arrayBuffer())));
  assert.equal((await call(admin,'/api/admin/education/product',{...draft,price:'9.99',downloadable:true})).status,409);
  assert.equal((await call(admin,'/api/admin/education/edition',{id:largeEdition.id})).status,200);
  const [{id:largeOrder}]=await query('INSERT INTO education_orders(user_id) VALUES($1) RETURNING id',[other.sub]);
  await query(`INSERT INTO education_order_items(order_id,product,version_id,price_id,title,terms,amount,currency)
    VALUES($1,$2,$3,$4,'Guide','Test terms',999,'gbp')`,[largeOrder,FOOD_GUIDE,largeEdition.id,price]);
  const largeSession={...session,id:'cs_test_large',metadata:{education_order:largeOrder},client_reference_id:largeOrder,
    payment_intent:{...session.payment_intent,id:'pi_test_large',latest_charge:{id:'ch_test_large',amount_refunded:0}}};
  await reconcileVerifiedPayment({checkout:{sessions:{retrieve:async()=>largeSession}}},false,largeOrder,largeSession.id,{id:'evt_large',type:'checkout.session.completed'});
  const largeLibrary=await (await call(other,'/api/education/library')).json();
  assert.ok(largeLibrary.items.some(item=>item.slug===FOOD_GUIDE));
  const purchasedPage=`${pg}&version=${largeEdition.id}`;
  assert.equal((await call(member,purchasedPage)).status,403);
  const purchased=await call(other,purchasedPage);
  assert.equal(purchased.status,200);
  const purchasedImage=(await purchased.json()).image;
  assert.notEqual(purchasedImage,rendered.image);
  assert.equal((await call(other,`${base}/download?version=${largeEdition.id}`)).status,403);
  // Artwork chosen by an administrator always wins over page one.
  assert.equal((await upload({kind:'cover',file:new Blob([unmarked],{type:'image/png'})})).status,200);
  const explicit=await coverKey();
  assert.equal(explicit.includes('/auto-'),false);
  assert.equal((await upload({kind:'publication',edition:'later',file:new Blob([bytes],{type:'application/pdf'})})).body.cover,'kept');
  assert.equal(await coverKey(),explicit);
  // Other publications never get an automatic cover.
  const otherGuide=await upload({slug:'30-day-barcode-challenge-complete-guide',kind:'publication',edition:'cover check',file:new Blob([bytes],{type:'application/pdf'})});
  assert.deepEqual(otherGuide.body,{ok:true});
  session.payment_intent.latest_charge.amount_refunded=999;
  await reconcile('evt_refund','charge.refunded');
  assert.equal((await call(member,pg)).status,403);
});
