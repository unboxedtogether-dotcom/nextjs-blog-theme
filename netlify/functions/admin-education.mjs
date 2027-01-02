import { pdfPartSize, pdfUploadLimit } from '../../utils/publication-upload.mjs';
import { FOOD_GUIDE, foodPrice } from './_shared/food-intelligence-price.mjs';
import { createHash, randomUUID } from 'node:crypto';
import { getUser } from '@netlify/identity';
import { PDFDocument } from 'pdf-lib';
import { authoriseAdmin } from './_shared/member-access.mjs';
import { approvedBytes,audit,canCheckout,deployContext,FREE_GUIDE,PAID_GUIDE,grant,isSameOrigin,json,liveCheckoutStatus,privateHeaders,publications,query,readyForCheckout,safeSlug,transaction,uuid } from './_shared/education.mjs';
import { adminCancel,adminRefundInvoice,ensurePortalConfiguration,planJoins,planProjection,prepareTierSandboxPrice,syncSubscription,TIER_ONE,verifyRecurringPrice } from './_shared/membership-payment.mjs';
import { prepareGuideSandboxPrice,stripeClient,verifyPrice } from './_shared/education-payment.mjs';
import { navigationOptions } from '../../utils/site-navigation.js';
import { ensureSandboxCatalogue } from './_shared/sandbox-catalogue.mjs';
import { productReadiness } from './_shared/product-readiness.mjs';
import { toMinorUnits } from '../../utils/money.mjs';

const text = (value,limit=300) => typeof value === 'string' ? value.trim().slice(0,limit) : '';
const bool = (value) => value === true;
const date = (value) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const integer = (value) => Number.isInteger(Number(value)) ? Math.max(-100000,Math.min(100000,Number(value))) : 0;
const artwork = { 'image/png':['png','89504e470d0a1a0a'],'image/jpeg':['jpg','ffd8ff'],'image/webp':['webp','52494646'] };
const states = ['draft','scheduled','published','hidden','archived'];
// Prices are typed in pounds and pence (for example 4.99) and stored in
// Stripe minor units (499). Older clients that still send minor units work too.
const priceFrom = (body) => (body.price !== undefined && body.price !== null && body.price !== '' ? toMinorUnits(body.price) : Number(body.amount));
const pageOf = (url, size = 50) => { const page = Math.max(1, Number(url.searchParams.get('page')) || 1); return { page, size, offset: (page - 1) * size }; };

async function sales(url, csv, live) {
  const params = [live,text(url.searchParams.get('search')),text(url.searchParams.get('status')),text(url.searchParams.get('product')),date(url.searchParams.get('from')),date(url.searchParams.get('to')),text(url.searchParams.get('fulfilment'))];
  const where = `FROM education_orders o JOIN education_order_items i ON i.order_id=o.id LEFT JOIN profiles p ON p.id=o.user_id
    LEFT JOIN LATERAL (SELECT EXISTS(SELECT 1 FROM education_entitlements e WHERE e.user_id=o.user_id AND e.product=i.product AND e.source='purchase' AND e.source_ref=o.id::text AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>now())) AS fulfilled) access ON true
    WHERE o.livemode=$1 AND ($2='' OR p.display_name ILIKE '%'||$2||'%' OR p.account_email ILIKE '%'||$2||'%' OR o.id::text=$2)
    AND ($3='' OR o.state=$3) AND ($4='' OR i.product=$4) AND ($5::timestamptz IS NULL OR o.created_at >= $5) AND ($6::timestamptz IS NULL OR o.created_at < $6+interval '1 day')
    AND ($7='' OR access.fulfilled=($7='fulfilled'))`;
  const paging = pageOf(url);
  const rows = await query(`SELECT o.id,o.user_id,o.state,o.created_at,o.paid_at,o.payment_intent,o.refunded,o.discount,p.display_name,p.account_email,i.title,i.product,i.amount,i.currency,access.fulfilled,count(*) OVER () AS total_rows ${where} ORDER BY o.created_at DESC ${csv ? '' : `LIMIT ${paging.size} OFFSET ${paging.offset}`}`,params);
  if (csv) {
    const headers = ['id','display_name','account_email','title','product','created_at','paid_at','amount','currency','state','payment_intent','refunded','discount','fulfilled'];
    const cell = (value) => { const output = String(value ?? ''); return `"${(/^[\s]*[=+\-@\t\r]/.test(output) ? `'${output}` : output).replaceAll('"','""')}"`; };
    return new Response([headers.join(','),...rows.map((row) => headers.map((key) => cell(row[key] instanceof Date ? row[key].toISOString() : row[key])).join(','))].join('\r\n'),{headers:{...privateHeaders,'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="education-orders.csv"'}});
  }
  const totals = await query(`SELECT i.currency,i.product,i.title,count(*) FILTER(WHERE o.paid_at IS NOT NULL)::int AS completed,
    coalesce(sum(i.amount) FILTER(WHERE o.paid_at IS NOT NULL),0)::int AS sales,coalesce(sum(o.refunded),0)::int AS refunds,
    coalesce(sum(o.discount),0)::int AS discounts,count(*) FILTER(WHERE o.state='pending')::int AS pending,
    count(*) FILTER(WHERE o.state='failed')::int AS failed,count(*) FILTER(WHERE o.state='disputed')::int AS disputed
    ${where} GROUP BY i.currency,i.product,i.title ORDER BY i.title`,params);
  const [grants] = await query(`SELECT count(*) FILTER(WHERE source='free')::int AS free,count(*) FILTER(WHERE source='complimentary')::int AS complimentary FROM education_entitlements WHERE ($1='' OR product=$1) AND ($2::timestamptz IS NULL OR granted_at >= $2) AND ($3::timestamptz IS NULL OR granted_at < $3+interval '1 day')`,[params[3],params[4],params[5]]);
  const total = rows[0] ? Number(rows[0].total_rows) : 0;
  return json({rows:rows.map(({total_rows:_ignored,...row}) => row),totals,grants,live,total,page:paging.page,pages:Math.max(1,Math.ceil(total/paging.size))});
}

async function productSave(body, admin, deployment) {
  const slug = body.slug;
  const status = states.includes(body.status) ? body.status : 'draft';
  const live = deployment==='production';
  const paid = body.price_type === 'paid';
  const releasesAt = date(body.releases_at);
  const title = text(body.title,200);
  const terms = text(body.terms,6000);
  const amount = priceFrom(body);
  const currency = (text(body.currency,3) || 'gbp').toLowerCase();
  const stripeProduct = text(body.stripe_product,100) || null;
  const stripePrice = text(body.stripe_price,100) || null;
  if (!safeSlug(slug)) return json({error:'Enter a product URL slug using lower-case letters, numbers and hyphens.'},400);
  if (!title) return json({error:'Enter a title.'},400);
  if (!text(body.summary)) return json({error:'Enter a short description.'},400);
  if (!text(body.author)) return json({error:'Enter the authors.'},400);
  if (!bool(body.online) && !bool(body.downloadable)) return json({error:'Choose at least one delivery method: online reading or PDF download.'},400);
  if (status==='scheduled' && !releasesAt) return json({error:'Choose a scheduled release date and time.'},400);
  if (!safeSlug(body.category) || !title || !text(body.summary) || !text(body.author) || (!bool(body.online) && !bool(body.downloadable)) || (status==='scheduled' && !releasesAt)) return json({error:'Complete the title, category, author, summary and delivery settings.'},400);
  if (slug===FREE_GUIDE && (paid || !body.online || !body.downloadable || !body.printable)) return json({error:'The existing challenge guide must stay free, readable, downloadable and printable.'},400);
  if (paid && (!Number.isInteger(amount) || amount < 1 || amount > 10000000 || !/^[a-z]{3}$/.test(currency))) return json({error:'Enter a price in pounds and pence, for example 4.99.'},400);
  if (paid && (stripePrice || stripeProduct) && (!/^prod_\w+$/.test(stripeProduct || '') || !/^price_\w+$/.test(stripePrice || ''))) return json({error:'Enter both Stripe identifiers.'},400);
  if (['scheduled','published'].includes(status)) {
    const [version] = await query(`SELECT * FROM education_versions WHERE product=$1 AND published_at<=coalesce($2,now()) ORDER BY published_at DESC LIMIT 1`,[slug,status==='scheduled' ? releasesAt : null]);
    if (!version || (version.asset_key!=='builtin-free' && !await approvedBytes(version))) return json({error:'This product cannot be published yet: upload a PDF edition and release it (Edition history → Release edition) first. Your other changes were not saved; save as Draft to keep them.'},409);
    if (paid) {
      const missing=[!canCheckout(deployment) && 'Stripe checkout is not configured in this environment',!stripeProduct && 'a Stripe Product ID',!stripePrice && 'a Stripe Price ID',!terms && 'purchase and access terms'].filter(Boolean);
      if (missing.length) return json({error:`This paid product cannot be published yet. Missing: ${missing.join(', ')}. Save as Draft to keep your changes.`},409);
      try { await verifyPrice(stripeClient(),stripeProduct,stripePrice,amount,currency,live); } catch { return json({error:'Stripe did not verify this one-off price, currency or product.'},409); }
    }
  }
  const saved=await transaction(async (execute) => {
    await execute('SELECT slug FROM education_products WHERE slug=$1 FOR UPDATE',[slug]);
    if (bool(body.downloadable) && (await execute('SELECT 1 FROM education_versions WHERE product=$1 AND original_size>$2 LIMIT 1',[slug,maxFile])).length)
      return false;
    await execute(`INSERT INTO education_products(slug,category,title,author,summary,description,audience,includes,author_bio,terms,format,status,releases_at,price_type,online,downloadable,printable,watermark,complimentary,updates_included,preview_enabled,featured,position)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23)
      ON CONFLICT(slug) DO UPDATE SET category=EXCLUDED.category,title=EXCLUDED.title,author=EXCLUDED.author,summary=EXCLUDED.summary,description=EXCLUDED.description,audience=EXCLUDED.audience,includes=EXCLUDED.includes,author_bio=EXCLUDED.author_bio,terms=EXCLUDED.terms,format=EXCLUDED.format,status=EXCLUDED.status,releases_at=EXCLUDED.releases_at,price_type=EXCLUDED.price_type,online=EXCLUDED.online,downloadable=EXCLUDED.downloadable,printable=EXCLUDED.printable,watermark=EXCLUDED.watermark,complimentary=EXCLUDED.complimentary,updates_included=EXCLUDED.updates_included,preview_enabled=EXCLUDED.preview_enabled,featured=EXCLUDED.featured,position=EXCLUDED.position`,
    [slug,body.category,title,text(body.author),text(body.summary,600),text(body.description,12000),text(body.audience,3000),text(body.includes,6000),text(body.author_bio,4000),terms,text(body.format,100)||'Digital guide',status,releasesAt,paid?'paid':'free',bool(body.online),bool(body.downloadable),bool(body.printable),bool(body.watermark),bool(body.complimentary),bool(body.updates_included),bool(body.preview_enabled),bool(body.featured),integer(body.position)]);
    const [old] = await execute('SELECT * FROM education_prices WHERE product=$1 AND livemode=$2 AND active FOR UPDATE',[slug,live]);
    if (old && (!paid || old.amount!==amount || old.currency!==currency || old.stripe_price!==stripePrice || old.stripe_product!==stripeProduct)) await execute('UPDATE education_prices SET active=false WHERE id=$1',[old.id]);
    if (paid && (!old || old.amount!==amount || old.currency!==currency || old.stripe_price!==stripePrice || old.stripe_product!==stripeProduct)) await execute('INSERT INTO education_prices(product,amount,currency,stripe_product,stripe_price,livemode) VALUES($1,$2,$3,$4,$5,$6)',[slug,amount,currency,stripeProduct,stripePrice,live]);
    if (Array.isArray(body.tiers)) {
      await execute('DELETE FROM education_membership_benefits WHERE product=$1',[slug]);
      await execute('INSERT INTO education_membership_benefits(tier_id,product) SELECT id,$1 FROM membership_tiers WHERE id=ANY($2::text[])',[slug,body.tiers.filter(safeSlug)]);
    }
    await audit(execute,admin,'product_saved',slug,{status});
    return true;
  });
  if (!saved) return json({error:'This publication has a PDF over 4 MB and must stay online-only.'},409);
  return json({ok:true});
}


const planStates = ['draft','published','hidden','archived'];

async function planSave(body, admin, deployment) {
  const slug = body.slug;
  const status = planStates.includes(body.status) ? body.status : 'draft';
  const live = deployment==='production';
  const amount = priceFrom(body);
  const currency = (text(body.currency,3) || 'gbp').toLowerCase();
  const interval = body.billing_interval==='year' ? 'year' : 'month';
  const name = text(body.name,200);
  const terms = text(body.terms,6000);
  const stripeProduct = text(body.stripe_product,100) || null;
  const stripePrice = text(body.stripe_price,100) || null;
  if (!safeSlug(slug) || !safeSlug(body.tier_id) || !name) return json({error:'Complete the plan URL slug, tier and name.'},400);
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000000 || !/^[a-z]{3}$/.test(currency)) return json({error:'Enter the recurring price in pounds and pence, for example 4.99.'},400);
  if ((stripePrice || stripeProduct) && (!/^prod_\w+$/.test(stripeProduct || '') || !/^price_\w+$/.test(stripePrice || ''))) return json({error:'Enter both Stripe identifiers.'},400);
  const [tier] = await query('SELECT id FROM membership_tiers WHERE id=$1',[body.tier_id]);
  if (!tier) return json({error:'Choose an existing membership tier.'},400);
  if (status==='published') {
    const missing=[!canCheckout(deployment) && 'Stripe checkout is not configured in this environment',!stripeProduct && 'a Stripe Product ID',!stripePrice && 'a recurring Stripe Price ID',!terms && 'membership terms'].filter(Boolean);
    if (missing.length) return json({error:`This membership plan cannot be published yet. Missing: ${missing.join(', ')}. Save as Draft to keep your changes.`},409);
    try { await verifyRecurringPrice(stripeClient(),stripeProduct,stripePrice,amount,currency,interval,live); } catch { return json({error:'Stripe did not verify this recurring price, interval, currency or product.'},409); }
  }
  await transaction(async (execute) => {
    await execute(`INSERT INTO membership_plans(slug,tier_id,name,summary,description,terms,status,position) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
      ON CONFLICT(slug) DO UPDATE SET tier_id=EXCLUDED.tier_id,name=EXCLUDED.name,summary=EXCLUDED.summary,description=EXCLUDED.description,terms=EXCLUDED.terms,status=EXCLUDED.status,position=EXCLUDED.position,updated_at=now()`,
    [slug,body.tier_id,name,text(body.summary,600),text(body.description,12000),terms,status,integer(body.position)]);
    const [old] = await execute('SELECT * FROM membership_plan_prices WHERE plan=$1 AND livemode=$2 AND active FOR UPDATE',[slug,live]);
    const changed = !old || old.amount!==amount || old.currency!==currency || old.billing_interval!==interval || old.stripe_price!==stripePrice || old.stripe_product!==stripeProduct;
    if (old && changed) await execute('UPDATE membership_plan_prices SET active=false WHERE id=$1',[old.id]);
    if (changed) await execute('INSERT INTO membership_plan_prices(plan,amount,currency,billing_interval,stripe_product,stripe_price,livemode) VALUES($1,$2,$3,$4,$5,$6,$7)',[slug,amount,currency,interval,stripeProduct,stripePrice,live]);
    if (Array.isArray(body.includes)) {
      await execute('DELETE FROM education_membership_benefits WHERE tier_id=$1',[body.tier_id]);
      await execute('INSERT INTO education_membership_benefits(tier_id,product) SELECT $1,slug FROM education_products WHERE slug=ANY($2::text[])',[body.tier_id,body.includes.filter(safeSlug)]);
    }
    await audit(execute,admin,'membership_plan_saved',slug,{status});
  });
  return json({ok:true});
}

async function subscriptions(url, live) {
  const params=[live,text(url.searchParams.get('search')),text(url.searchParams.get('status'))];
  const paging=pageOf(url);
  const rows=await query(`SELECT count(*) OVER () AS total_rows,s.id,s.user_id,s.status,s.cancel_at_period_end,s.current_period_end,s.started_at,s.canceled_at,s.ended_at,s.created_at,s.stripe_subscription,s.stripe_customer,
      mp.name,price.amount,price.currency,price.billing_interval,p.display_name,p.account_email,
      coalesce((SELECT jsonb_agg(jsonb_build_object('id',i.id,'number',i.number,'status',i.status,'amount_paid',i.amount_paid,'amount_refunded',i.amount_refunded,'currency',i.currency,'paid_at',i.paid_at,'payment_intent',i.payment_intent) ORDER BY coalesce(i.paid_at,i.created_at) DESC)
        FROM membership_invoices i WHERE i.subscription_id=s.id),'[]'::jsonb) AS invoices
    FROM membership_subscriptions s JOIN membership_plans mp ON mp.slug=s.plan JOIN membership_plan_prices price ON price.id=s.price_id LEFT JOIN profiles p ON p.id=s.user_id
    WHERE s.livemode=$1 AND ($2='' OR p.display_name ILIKE '%'||$2||'%' OR p.account_email ILIKE '%'||$2||'%' OR s.id::text=$2 OR s.stripe_subscription=$2)
      AND ($3='' OR s.status=$3 OR ($3='problem' AND s.status IN ('past_due','unpaid','incomplete')) OR ($3='paid' AND s.status IN ('active','trialing','past_due')))
    ORDER BY s.created_at DESC LIMIT ${paging.size} OFFSET ${paging.offset}`,params);
  const totals=await query(`SELECT mp.name,price.currency,count(*) FILTER(WHERE s.status IN ('active','trialing','past_due'))::int AS active,
      count(*) FILTER(WHERE s.status IN ('active','trialing','past_due') AND s.cancel_at_period_end)::int AS cancelling,
      count(*) FILTER(WHERE s.status='past_due')::int AS past_due,count(*) FILTER(WHERE s.status='canceled')::int AS cancelled,
      coalesce(sum(CASE WHEN price.billing_interval='year' THEN price.amount/12 ELSE price.amount END) FILTER(WHERE s.status IN ('active','trialing','past_due') AND NOT s.cancel_at_period_end),0)::int AS monthly_recurring,
      coalesce(sum((SELECT coalesce(sum(i.amount_paid),0) FROM membership_invoices i WHERE i.subscription_id=s.id)),0)::int AS collected,
      coalesce(sum((SELECT coalesce(sum(i.amount_refunded),0) FROM membership_invoices i WHERE i.subscription_id=s.id)),0)::int AS refunded
    FROM membership_subscriptions s JOIN membership_plans mp ON mp.slug=s.plan JOIN membership_plan_prices price ON price.id=s.price_id
    WHERE s.livemode=$1 AND s.status NOT IN ('pending','expired') GROUP BY mp.name,price.currency ORDER BY mp.name`,[live]);
  const total=rows[0]?Number(rows[0].total_rows):0;
  return json({rows:rows.map(({total_rows:_ignored,...row}) => row),totals,live,total,page:paging.page,pages:Math.max(1,Math.ceil(total/paging.size))});
}

async function linkFoodGuidePrice(body, actor, deployment) {
  const live = deployment==='production';
  if (!canCheckout(deployment) || body.live!==live || body.confirm!==true || !Number.isInteger(body.amount)) {
    return json({error:'Check the payment environment and confirm the saved price first.'},409);
  }
  const [row] = await query(`SELECT p.title,pr.id,pr.amount,pr.stripe_price,pr.stripe_product FROM education_products p
    JOIN education_prices pr ON pr.product=p.slug AND pr.active AND pr.livemode=$2
    WHERE p.slug=$1 AND p.status='draft' AND p.price_type='paid' AND pr.currency='gbp'`,[FOOD_GUIDE,live]);
  if (!row || row.amount!==body.amount || row.title!==body.title || row.stripe_price || row.stripe_product) {
    return json({error:'Refresh Products and check the saved draft, price and existing Stripe IDs.'},409);
  }
  let ids;
  try {
    const stripe=stripeClient();
    ids=await foodPrice(stripe,row.title,row.amount,live);
    await verifyPrice(stripe,ids.product,ids.price,row.amount,'gbp',live);
  } catch {
    return json({error:'The Stripe price could not be verified. Check for an existing product and price in Stripe, or check the key permissions. You can also enter both IDs manually.'},409);
  }
  const linked=await transaction(async (execute)=>{
    const [current]=await execute("SELECT title,status,price_type FROM education_products WHERE slug=$1 FOR UPDATE",[FOOD_GUIDE]);
    if(current?.title!==row.title || current.status!=='draft' || current.price_type!=='paid') return false;
    const [updated]=await execute(`UPDATE education_prices SET stripe_product=$1,stripe_price=$2
      WHERE id=$3 AND product=$4 AND livemode=$5 AND active AND amount=$6 AND currency='gbp'
      AND stripe_product IS NULL AND stripe_price IS NULL RETURNING id`,[ids.product,ids.price,row.id,FOOD_GUIDE,live,row.amount]);
    if(!updated) return false;
    await audit(execute,actor,'food_guide_price_linked',FOOD_GUIDE,{amount:row.amount,currency:'gbp',live});
    return true;
  });
  return linked ? json({ok:true}) : json({error:'The draft changed during verification. Refresh Products and check the Stripe price.'},409);
}

async function publishGuideSandbox(admin, deployment) {
  const [guide]=await query(`SELECT p.*,price.amount,price.currency,price.stripe_product,price.stripe_price
    FROM education_products p JOIN education_prices price ON price.product=p.slug AND price.active AND NOT price.livemode
    WHERE p.slug=$1 AND p.price_type='paid' AND p.status IN ('draft','published')`,[PAID_GUIDE]);
  if (!guide || guide.amount!==499 || guide.currency!=='gbp' || !text(guide.terms)) return json({error:'Save the Complete Guide as a £4.99 one-off guide with purchase terms first.'},409);
  const [version]=await query('SELECT * FROM education_versions WHERE product=$1 AND published_at<=now() ORDER BY published_at DESC LIMIT 1',[PAID_GUIDE]);
  if (!version || !await approvedBytes(version)) return json({error:'Release a verified edition of the Complete Guide first.'},409);
  if (!guide.stripe_product && !guide.stripe_price) {
    try { Object.assign(guide,await prepareGuideSandboxPrice(stripeClient(),guide.title)); }
    catch { return json({error:'Stripe could not prepare the £4.99 sandbox price. Check the sandbox key’s product and price permissions.'},502); }
  }
  return productSave({...guide,status:'published'},admin,deployment);
}

async function publishTierSandbox(admin, deployment) {
  const [plan]=await query(`SELECT mp.*,price.amount,price.currency,price.billing_interval,price.stripe_product,price.stripe_price FROM membership_plans mp
    JOIN membership_plan_prices price ON price.plan=mp.slug AND price.active AND NOT price.livemode WHERE mp.slug=$1`,[TIER_ONE]);
  if (!plan || plan.amount!==499 || plan.currency!=='gbp' || plan.billing_interval!=='month' || !text(plan.terms)) return json({error:'Save Tier 1 as a £4.99 monthly plan with membership terms first.'},409);
  if (!plan.stripe_product && !plan.stripe_price) {
    try { Object.assign(plan,await prepareTierSandboxPrice(stripeClient(),plan.name)); }
    catch { return json({error:'Stripe could not prepare the £4.99 monthly sandbox price. Check the sandbox key’s product and price permissions.'},502); }
  }
  return planSave({...plan,status:'published'},admin,deployment);
}

// One action that prepares the whole sandbox catalogue in a non-production
// deploy: the Complete Guide, Tier 1 and the billing portal configuration.
// Each step reuses what already exists, so it is safe to run repeatedly.
async function prepareSandbox(admin, deployment) {
  if (!readyForCheckout(deployment)) return json({error:'Sandbox setup requires a Stripe sandbox secret key and webhook secret in this non-production deploy.'},409);
  const steps=[];
  const [guide]=await query('SELECT status FROM education_products WHERE slug=$1',[PAID_GUIDE]);
  if (guide?.status!=='published') {
    const result=await publishGuideSandbox(admin,deployment);
    if (!result.ok) return result;
  }
  steps.push('Complete Guide published for test purchases');
  const [plan]=await query('SELECT status FROM membership_plans WHERE slug=$1',[TIER_ONE]);
  if (plan?.status!=='published') {
    const result=await publishTierSandbox(admin,deployment);
    if (!result.ok) return result;
  }
  steps.push('Tier 1 membership published for test subscriptions');
  try { await ensurePortalConfiguration(stripeClient(),false); steps.push('Billing portal configured'); }
  catch { return json({error:'Products are ready, but Stripe could not configure the billing portal. Check the sandbox key’s billing portal permission.'},502); }
  await audit(query,admin,'sandbox_catalogue_prepared');
  const ids=await query(`SELECT 'guide' AS item,stripe_product,stripe_price FROM education_prices WHERE product=$1 AND active AND NOT livemode
    UNION ALL SELECT 'tier-1',stripe_product,stripe_price FROM membership_plan_prices WHERE plan=$2 AND active AND NOT livemode`,[PAID_GUIDE,TIER_ONE]);
  return json({ok:true,steps,ids});
}

// Netlify accepts 6 MB per request and encodes binary bodies as base64, which
// leaves about 4.5 MB. 4 MiB plus the form fields stays safely inside that.
const maxFile = 4 * 1024 * 1024;

// Uses page one of the uploaded edition as the Food Intelligence cover. Artwork
// an administrator uploaded is never replaced; an automatic cover is refreshed
// only while the guide is still a draft.
async function coverFromFirstPage(slug, bytes, admin) {
  const automatic=`art/${slug}/auto-`;
  const replaceable=`slug=$1 AND (cover_key IS NULL OR (status='draft' AND starts_with(cover_key,$2)))`;
  const [open]=await query(`SELECT 1 FROM education_products WHERE ${replaceable}`,[slug,automatic]);
  if (!open) return 'kept';
  let document;
  try {
    const {openPublication,renderPublicationPage}=await import('./_shared/publication-render.mjs');
    document=await openPublication(bytes);
    const image=Buffer.from((await renderPublicationPage(document,1)).image,'base64');
    if (image.length>maxFile) return 'failed';
    const key=`${automatic}${randomUUID()}.png`;
    await publications().set(key,image);
    const saved=await transaction(async (execute) => {
      const [row]=await execute(`UPDATE education_products SET cover_key=$3 WHERE ${replaceable} RETURNING slug`,[slug,automatic,key]);
      if (row) await audit(execute,admin,'cover_extracted',slug);
      return Boolean(row);
    });
    if (!saved) await publications().delete(key);
    return saved?'created':'kept';
  } catch {
    // The edition is already stored, so a cover problem must not report a failed upload.
    console.error('Cover extraction failed');
    return 'failed';
  } finally {
    await document?.loadingTask.destroy().catch(() => {});
  }
}

async function storePdf(bytes,{slug,edition,changes,publishedAt,admin,environment},execute) {
  if (!edition || bytes.toString('ascii',0,5)!=='%PDF-') return json({error:'Choose a valid PDF and enter an edition.'},400);
  let doc;
  try { doc=await PDFDocument.load(bytes); }
  catch { return json({error:'The PDF could not be opened. Check that it is a valid, unencrypted PDF.'},400); }
  const pages=doc.getPageCount();
  if (pages<1 || pages>400 || doc.getPages().some((page) => {
    const {width,height}=page.getSize();
    return !Number.isFinite(width) || !Number.isFinite(height) || Math.min(width,height)<10 || Math.max(width,height)>10000;
  })) return json({error:'The PDF has unsupported page dimensions or page count.'},400);
  const digest=createHash('sha256').update(bytes).digest('hex');
  const key=`original/${environment}/${slug}/${digest}`;
  const [product]=await execute('SELECT downloadable FROM education_products WHERE slug=$1 FOR UPDATE',[slug]);
  if (!product) return json({error:'The selected publication no longer exists.'},404);
  if (product.downloadable && bytes.length>maxFile) return json({error:'PDFs over 4 MB are supported for online reading only. This publication allows PDF downloads.'},409);
  const [previous]=await execute('SELECT 1 FROM education_versions WHERE product=$1 AND edition=$2',[slug,edition]);
  if (previous) return json({error:'This edition already exists. Enter a new edition number.'},409);
  await publications().set(key,bytes);
  await execute(`INSERT INTO education_versions(product,edition,asset_key,sha256,page_count,uploaded_by,changes,published_at,original_size)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)`,[slug,edition,key,digest,pages,admin,changes,publishedAt,bytes.length]);
  await audit(execute,admin,'publication_uploaded',slug,{edition});
  return null;
}

async function savePdf(bytes, details) {
  const error=await transaction((execute)=>storePdf(bytes,details,execute));
  if (error) return error;
  return json(details.slug===FOOD_GUIDE?{ok:true,cover:await coverFromFirstPage(details.slug,bytes,details.admin)}:{ok:true});
}

const stagingKey=(upload,index)=>`pending/${upload.environment}/${upload.id}/${index}`;
async function clearParts(upload) {
  // Include a part written just before an interrupted database commit.
  const count=Math.min(upload.next_part+1,Math.ceil(upload.size/pdfPartSize));
  const store=publications();
  for (let index=0;index<count;index+=5) {
    await Promise.all(Array.from({length:Math.min(5,count-index)},(_,offset)=>store.delete(stagingKey(upload,index+offset))));
  }
}

async function pdfUpload(request,url,action,admin,environment) {
  if (action==='pdf-start') {
    const body=await request.json();
    const {slug,size}=body;
    const edition=text(body.edition,80);
    if (!safeSlug(slug) || slug===FREE_GUIDE || !edition) return json({error:'Choose a supported publication and enter an edition.'},400);
    if (!Number.isInteger(size) || size<1 || size>pdfUploadLimit) return json({error:'Choose a PDF no larger than 50 MB.'},413);
    return transaction(async (execute)=>{
      const [product]=await execute('SELECT downloadable FROM education_products WHERE slug=$1',[slug]);
      if (!product) return json({error:'Publication not found.'},404);
      if (product.downloadable && size>maxFile) return json({error:'PDFs over 4 MB are supported for online reading only. This publication allows PDF downloads.'},409);
      if ((await execute('SELECT 1 FROM education_versions WHERE product=$1 AND edition=$2',[slug,edition])).length)
        return json({error:'This edition already exists. Enter a new edition number.'},409);
      // Serialize replacement even when the actor has no previous session.
      await execute('SELECT pg_advisory_xact_lock(hashtext($1))',[environment+':education-pdf:'+admin]);
      const [previous]=await execute('SELECT * FROM education_pdf_uploads WHERE actor=$1 AND environment=$2 FOR UPDATE',[admin,environment]);
      if (previous) {
        await clearParts(previous);
        await execute('DELETE FROM education_pdf_uploads WHERE id=$1',[previous.id]);
      }
      const [upload]=await execute(`INSERT INTO education_pdf_uploads(actor,environment,product,edition,changes,size)
        VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,[admin,environment,slug,edition,text(body.changes,4000),size]);
      return json({id:upload.id});
    });
  }

  const id=url.searchParams.get('id');
  if (!uuid(id)) return json({error:'Invalid upload session.'},400);
  const result=await transaction(async (execute)=>{
    const [upload]=await execute(`SELECT *, expires_at>now() AS active FROM education_pdf_uploads
      WHERE id=$1 AND actor=$2 AND environment=$3 FOR UPDATE`,[id,admin,environment]);
    if (!upload?.active) return {response:json({error:'This upload session is unavailable or expired. Start a new upload.'},404)};
    if (upload.completed) {
      return {response:action==='pdf-finish'?json({ok:true}):json({error:'This upload has already finished.'},409)};
    }
    const parts=Math.ceil(upload.size/pdfPartSize);
    const store=publications();
    if (action==='pdf-part') {
      const parameter=url.searchParams.get('part');
      const index=Number(parameter);
      if (parameter===null || !Number.isInteger(index) || index<0 || index>=parts || index>upload.next_part)
        return {response:json({error:'An upload part arrived out of order. Start a new upload.'},409)};
      if (index<upload.next_part) return {response:json({ok:true})};
      const size=Math.min(pdfPartSize,upload.size-index*pdfPartSize);
      if (Number(request.headers.get('content-length'))>size) return {response:json({error:'The upload part exceeds the expected size.'},413)};
      const bytes=Buffer.from(await request.arrayBuffer());
      if (bytes.length!==size) return {response:json({error:'An upload part has the wrong size. Try uploading the file again.'},400)};
      await store.set(stagingKey(upload,index),bytes);
      await execute('UPDATE education_pdf_uploads SET next_part=next_part+1 WHERE id=$1',[id]);
      return {response:json({ok:true})};
    }
    if (upload.next_part!==parts) return {response:json({error:'The PDF upload is incomplete.'},409)};
    const bytes=Buffer.allocUnsafe(upload.size);
    for (let start=0;start<parts;start+=5) {
      const batch=await Promise.all(Array.from({length:Math.min(5,parts-start)},(_,index)=>
        store.get(stagingKey(upload,start+index),{type:'arrayBuffer'})));
      for (const [index,part] of batch.entries()) {
        const offset=(start+index)*pdfPartSize;
        if (part?.byteLength!==Math.min(pdfPartSize,upload.size-offset))
          return {response:json({error:'An upload part is missing or damaged. Start a new upload.'},409)};
        bytes.set(new Uint8Array(part),offset);
      }
    }
    const error=await storePdf(bytes,{slug:upload.product,edition:upload.edition,changes:upload.changes,admin,environment,publishedAt:null},execute);
    if (error) return {response:error};
    await execute('UPDATE education_pdf_uploads SET completed=true WHERE id=$1',[id]);
    return {upload,bytes};
  });
  if (result.response) return result.response;
  const {bytes,upload}=result;
  const cover=upload.product===FOOD_GUIDE?await coverFromFirstPage(upload.product,bytes,admin):undefined;
  await clearParts(upload).catch(()=>console.error('Could not clean up publication upload parts'));
  return json({ok:true,cover});
}

async function upload(request, admin, environment) {
  if (Number(request.headers.get('content-length')) > maxFile+100_000) return json({error:'The maximum file size is 4 MB.'},413);
  const form = await request.formData();
  const slug = form.get('slug');
  const kind = form.get('kind');
  const file = form.get('file');
  const [product] = safeSlug(slug) ? await query('SELECT slug FROM education_products WHERE slug=$1',[slug]) : [];
  if (!product || !file?.size || file.size > maxFile || !['publication','cover','sample'].includes(kind)) return json({error:'Choose a product and a supported file no larger than 4 MB.'},400);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (kind==='publication') {
    if (slug===FREE_GUIDE) return json({error:'The Free Information Guide uses the existing approved challenge artwork.'},409);
    return await savePdf(bytes,{slug,edition:text(form.get('edition'),80),changes:text(form.get('changes'),4000),
      publishedAt:date(form.get('published_at')),admin,environment});
  } else {
    const definition=artwork[file.type];
    if (!definition || !bytes.toString('hex',0,definition[1].length/2).startsWith(definition[1]) || (file.type==='image/webp' && bytes.toString('ascii',8,12)!=='WEBP')) return json({error:'Use a PNG, JPEG or WebP image.'},400);
    const key=`art/${slug}/${randomUUID()}.${definition[0]}`;
    await publications().set(key,bytes);
    await transaction(async (execute) => {
      await execute(`UPDATE education_products SET ${kind==='cover'?'cover_key':'sample_key'}=$2 WHERE slug=$1`,[slug,key]);
      await audit(execute,admin,`${kind}_uploaded`,slug);
    });
  }
  return json({ok:true});
}

export default async function adminEducation(request,context) {
  const user=await getUser();
  if (!user) return json({error:'Please log in.'},401);
  if (!await authoriseAdmin(user)) return json({error:'Forbidden.'},403);
  const url=new URL(request.url);
  const [, , , , action] = url.pathname.split('/');
  const deployment=deployContext(context);
  const live=deployment==='production';
  try {
    if (request.method==='GET') await ensureSandboxCatalogue(deployment);
    if (request.method==='GET') {
      if (action==='sales' || action==='export') {
        if (action==='export') await audit(query,user.id,'sales_export');
        return await sales(url,action==='export',live);
      }
      const search=text(url.searchParams.get('member'));
      if (action==='members') return json({members:search.length<2?[]:await query(`SELECT id,display_name,account_email FROM profiles WHERE display_name ILIKE '%'||$1||'%' OR account_email ILIKE '%'||$1||'%' ORDER BY display_name LIMIT 30`,[search])});
      if (action==='licence') {
        const reference=url.searchParams.get('reference');
        if (!uuid(reference)) return json({grants:[]});
        await audit(query,user.id,'licence_lookup',reference);
        return json({grants:await query(`SELECT l.user_id,l.product,p.display_name,e.id,e.source,e.granted_at,e.expires_at,e.revoked_at,e.granted_by,e.reason FROM education_licences l JOIN profiles p ON p.id=l.user_id LEFT JOIN education_entitlements e ON e.user_id=l.user_id AND e.product=l.product WHERE l.reference=$1`,[reference])});
      }
      if (action==='grants') {
        const paging=pageOf(url);
        const rows=await query(`SELECT count(*) OVER () AS total_rows,e.id,e.user_id,e.product,ep.title,e.granted_at,e.expires_at,e.revoked_at,e.granted_by,g.display_name AS granted_by_name,e.reason,l.reference,p.display_name FROM education_entitlements e JOIN education_licences l USING(user_id,product) JOIN profiles p ON p.id=e.user_id LEFT JOIN profiles g ON g.id=e.granted_by LEFT JOIN education_products ep ON ep.slug=e.product WHERE e.source='complimentary' AND ($1='' OR e.user_id=$1) ORDER BY e.granted_at DESC LIMIT ${paging.size} OFFSET ${paging.offset}`,[search]);
        const total=rows[0]?Number(rows[0].total_rows):0;
        return json({grants:rows.map(({total_rows:_ignored,...row}) => row),total,page:paging.page,pages:Math.max(1,Math.ceil(total/paging.size))});
      }
      if (action==='subscriptions') return await subscriptions(url,live);
      const [products,categories,versions,tiers,benefits,navigation,campaigns,plans]=await Promise.all([
        query(`SELECT p.*,price.amount,price.currency,price.stripe_product,price.stripe_price FROM education_products p LEFT JOIN education_prices price ON price.product=p.slug AND price.active AND price.livemode=$1 ORDER BY p.position,p.title`,[live]),
        query('SELECT * FROM education_categories ORDER BY name'),query('SELECT id,product,edition,page_count,uploaded_at,published_at,coalesce(published_at<=now(),false) AS released,uploaded_by,changes FROM education_versions ORDER BY uploaded_at DESC'),query('SELECT id,name FROM membership_tiers ORDER BY name'),query('SELECT * FROM education_membership_benefits'),query('SELECT links FROM education_navigation WHERE id=true'),query('SELECT * FROM education_campaigns ORDER BY priority DESC'),
        query(`SELECT ${planProjection} FROM membership_plans mp ${planJoins} ORDER BY mp.position,mp.name`,[live]),
      ]);
      const readiness=await productReadiness(deployment);
      return json({products,categories,versions,tiers,benefits,links:navigation[0]?.links,campaigns,plans,readiness,checkout:canCheckout(deployment),live,sandbox:readyForCheckout(deployment),liveStatus:liveCheckoutStatus(deployment)});
    }
    if (request.method!=='POST') return json({error:'Method not allowed.'},405);
    if (!isSameOrigin(request)) return json({error:'Invalid origin.'},403);
    const environment=live?'production':'preview';
    if (action==='upload') return await upload(request,user.id,environment);
    if (['pdf-start','pdf-part','pdf-finish'].includes(action)) return await pdfUpload(request,url,action,user.id,environment);
    const body=await request.json();
    if (action==='link-food-guide-price') return await linkFoodGuidePrice(body,user.id,deployment);
    if (action==='publish-guide-sandbox') {
      if (deployment!=='deploy-preview' || !canCheckout(deployment)) return json({error:'Publishing for a test purchase requires Stripe sandbox configuration in Deploy Preview.'},409);
      return await publishGuideSandbox(user.id,deployment);
    }
    if (action==='prepare-sandbox') return await prepareSandbox(user.id,deployment);
    if (action==='plan') return await planSave(body,user.id,deployment);
    if (action==='tier' && safeSlug(body.id) && text(body.name,100)) {
      await transaction(async (execute) => {
        await execute('INSERT INTO membership_tiers(id,name) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name',[body.id,text(body.name,100)]);
        await audit(execute,user.id,'membership_tier_saved',body.id);
      });
      return json({ok:true});
    }
    if (['subscription-cancel','subscription-sync','invoice-refund'].includes(action)) {
      if (!canCheckout(deployment)) return json({error:'Stripe is not configured for this environment.'},409);
      const stripe=stripeClient();
      if (action==='invoice-refund') return await adminRefundInvoice(stripe,live,text(body.id,100),user.id) ? json({ok:true}) : json({error:'This invoice has no refundable payment.'},404);
      if (!uuid(body.id)) return json({error:'Choose a subscription.'},400);
      if (action==='subscription-cancel') return await adminCancel(stripe,live,body.id,body.immediately===true,user.id) ? json({ok:true}) : json({error:'This subscription is not linked to Stripe in this environment.'},404);
      const [row]=await query('SELECT stripe_subscription FROM membership_subscriptions WHERE id=$1 AND livemode=$2',[body.id,live]);
      return row?.stripe_subscription && await syncSubscription(stripe,live,row.stripe_subscription,{actor:user.id}) ? json({ok:true}) : json({error:'This subscription is not linked to Stripe in this environment.'},404);
    }
    if (action==='product') return await productSave(body,user.id,deployment);
    if (action==='category' && safeSlug(body.slug) && text(body.name)) {
      await transaction(async (execute) => {
        await execute('INSERT INTO education_categories (slug,name) VALUES($1,$2) ON CONFLICT(slug) DO UPDATE SET name=EXCLUDED.name',[body.slug,text(body.name)]);
        await audit(execute,user.id,'category_saved',body.slug);
      });
    } else if (action==='edition' && uuid(body.id)) {
      await transaction(async (execute) => {
        const [edition]=await execute('UPDATE education_versions SET published_at=$2 WHERE id=$1 AND published_at IS NULL RETURNING product',[body.id,date(body.published_at)||new Date().toISOString()]);
        if (edition) await audit(execute,user.id,'edition_published',body.id);
      });
    } else if (action==='grant' && safeSlug(body.product) && text(body.member,100) && text(body.reason,1000)) {
      const expires=date(body.expires);
      if (body.expires && (!expires || new Date(expires)<=new Date())) return json({error:'Choose a future expiry date.'},400);
      // Any publication can be granted, whatever its price or status. It only
      // needs a released edition, because that is what the member reads.
      const refused=await transaction(async (execute) => {
        const [version]=await execute(`SELECT v.id,p.updates_included FROM education_products p JOIN education_versions v ON v.product=p.slug WHERE p.slug=$1 AND v.published_at<=now() ORDER BY v.published_at DESC LIMIT 1`,[body.product]);
        const [member]=await execute('SELECT id FROM profiles WHERE id=$1',[body.member]);
        if (!member) return json({error:'Member not found.'},404);
        if (!version) return json({error:'This publication has no released edition yet. Upload its PDF and release the edition in Products and education first.'},409);
        const [entry]=await grant(execute,{userId:member.id,product:body.product,source:'complimentary',sourceRef:randomUUID(),version:version.id,updates:version.updates_included,actor:user.id,reason:text(body.reason,1000),expires});
        await audit(execute,user.id,'complimentary_granted',entry.id);
        return null;
      });
      if (refused) return refused;
    } else if (action==='revoke' && uuid(body.id)) {
      await transaction(async (execute) => {
        const [entry]=await execute(`UPDATE education_entitlements SET revoked_at=now() WHERE id=$1 AND source='complimentary' AND revoked_at IS NULL RETURNING id`,[body.id]);
        if (entry) await audit(execute,user.id,'complimentary_revoked',entry.id);
      });
    } else if (action==='navigation' && Array.isArray(body.links)) {
      const links=[];
      for (const link of body.links.slice(0,70)) {
        const href=text(link.href,120);
        if (links.some((item) => item.href===href)) continue;
        const option=navigationOptions.find((item) => item.href===href);
        const slug=href.startsWith('/education/') && href.slice('/education/'.length);
        const [product]=!option && safeSlug(slug) ? await query('SELECT slug,title FROM education_products WHERE slug=$1',[slug]) : [];
        if (!option && !product) continue;
        links.push({href,label:option?.label || product.title,group:['main','explore','off'].includes(link.group)?link.group:'explore',featured:bool(link.featured)});
      }
      await transaction(async (execute) => {
        await execute(`INSERT INTO education_navigation(id,links) VALUES(true,$1) ON CONFLICT(id) DO UPDATE SET links=EXCLUDED.links`,[JSON.stringify(links)]);
        await audit(execute,user.id,'navigation_changed');
      });
    } else if (action==='campaign' && safeSlug(body.id) && safeSlug(body.product) && text(body.headline,150)) {
      await transaction(async (execute) => {
        await execute(`INSERT INTO education_campaigns(id,product,headline,description,enabled,starts_at,ends_at,priority,audience,paths) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
          ON CONFLICT(id) DO UPDATE SET product=EXCLUDED.product,headline=EXCLUDED.headline,description=EXCLUDED.description,enabled=EXCLUDED.enabled,starts_at=EXCLUDED.starts_at,ends_at=EXCLUDED.ends_at,priority=EXCLUDED.priority,audience=EXCLUDED.audience,paths=EXCLUDED.paths`,[body.id,body.product,text(body.headline,150),text(body.description,600),bool(body.enabled),date(body.starts_at),date(body.ends_at),integer(body.priority),['all','members','guests'].includes(body.audience)?body.audience:'all',Array.isArray(body.paths)?body.paths.slice(0,30).filter((path) => /^\/(?:[a-z0-9-]+\/?)*$/.test(path)):[]]);
        await audit(execute,user.id,'campaign_saved',body.id);
      });
    } else return json({error:'Check the required fields and try again.'},400);
    return json({ok:true});
  } catch {
    return json({error:'The request could not be saved. Check that the values and edition are valid and unique.'},400);
  }
}

export const config={path:'/api/admin/education/*'};
