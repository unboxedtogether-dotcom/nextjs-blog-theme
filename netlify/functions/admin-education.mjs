import { createHash, randomUUID } from 'node:crypto';
import { getUser } from '@netlify/identity';
import { PDFDocument } from 'pdf-lib';
import { authoriseAdmin } from './_shared/member-access.mjs';
import { approvedBytes,audit,canCheckout,deployContext,FREE_GUIDE,PAID_GUIDE,grant,isSameOrigin,json,privateHeaders,publications,query,safeSlug,transaction,uuid } from './_shared/education.mjs';
import { prepareGuideSandboxPrice,stripeClient,verifyPrice } from './_shared/education-payment.mjs';
import { navigationOptions } from '../../utils/site-navigation.js';

const text = (value,limit=300) => typeof value === 'string' ? value.trim().slice(0,limit) : '';
const bool = (value) => value === true;
const date = (value) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : null;
const integer = (value) => Number.isInteger(Number(value)) ? Math.max(-100000,Math.min(100000,Number(value))) : 0;
const artwork = { 'image/png':['png','89504e470d0a1a0a'],'image/jpeg':['jpg','ffd8ff'],'image/webp':['webp','52494646'] };
const states = ['draft','scheduled','published','hidden','archived'];

async function sales(url, csv, live) {
  const params = [live,text(url.searchParams.get('search')),text(url.searchParams.get('status')),text(url.searchParams.get('product')),date(url.searchParams.get('from')),date(url.searchParams.get('to')),text(url.searchParams.get('fulfilment'))];
  const where = `FROM education_orders o JOIN education_order_items i ON i.order_id=o.id LEFT JOIN profiles p ON p.id=o.user_id
    LEFT JOIN LATERAL (SELECT EXISTS(SELECT 1 FROM education_entitlements e WHERE e.user_id=o.user_id AND e.product=i.product AND e.source='purchase' AND e.source_ref=o.id::text AND e.revoked_at IS NULL AND (e.expires_at IS NULL OR e.expires_at>now())) AS fulfilled) access ON true
    WHERE o.livemode=$1 AND ($2='' OR p.display_name ILIKE '%'||$2||'%' OR p.account_email ILIKE '%'||$2||'%' OR o.id::text=$2)
    AND ($3='' OR o.state=$3) AND ($4='' OR i.product=$4) AND ($5::timestamptz IS NULL OR o.created_at >= $5) AND ($6::timestamptz IS NULL OR o.created_at < $6+interval '1 day')
    AND ($7='' OR access.fulfilled=($7='fulfilled'))`;
  const rows = await query(`SELECT o.id,o.user_id,o.state,o.created_at,o.paid_at,o.payment_intent,o.refunded,o.discount,p.display_name,p.account_email,i.title,i.product,i.amount,i.currency,access.fulfilled ${where} ORDER BY o.created_at DESC LIMIT ${csv ? 10000 : 200}`,params);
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
  return json({rows,totals,grants,live});
}

async function productSave(body, admin, deployment) {
  const slug = body.slug;
  const status = states.includes(body.status) ? body.status : 'draft';
  const live = deployment==='production';
  const paid = body.price_type === 'paid';
  const releasesAt = date(body.releases_at);
  const title = text(body.title,200);
  const terms = text(body.terms,6000);
  const amount = Number(body.amount);
  const currency = text(body.currency,3).toLowerCase();
  const stripeProduct = text(body.stripe_product,100) || null;
  const stripePrice = text(body.stripe_price,100) || null;
  if (!safeSlug(slug) || !safeSlug(body.category) || !title || !text(body.summary) || !text(body.author) || (!bool(body.online) && !bool(body.downloadable)) || (status==='scheduled' && !releasesAt)) return json({error:'Complete the title, category, author, summary and delivery settings.'},400);
  if (slug===FREE_GUIDE && (paid || !body.online || !body.downloadable || !body.printable)) return json({error:'The existing challenge guide must stay free, readable, downloadable and printable.'},400);
  if (paid && (!Number.isInteger(amount) || amount < 1 || amount > 10000000 || !/^[a-z]{3}$/.test(currency))) return json({error:'Enter a valid price in minor currency units.'},400);
  if (paid && (stripePrice || stripeProduct) && (!/^prod_\w+$/.test(stripeProduct || '') || !/^price_\w+$/.test(stripePrice || ''))) return json({error:'Enter both Stripe identifiers.'},400);
  if (['scheduled','published'].includes(status)) {
    const [version] = await query(`SELECT * FROM education_versions WHERE product=$1 AND published_at<=coalesce($2,now()) ORDER BY published_at DESC LIMIT 1`,[slug,status==='scheduled' ? releasesAt : null]);
    if (!version || (version.asset_key!=='builtin-free' && !await approvedBytes(version))) return json({error:'Upload and verify a published edition before making this product public.'},409);
    if (paid) {
      if (!canCheckout(deployment) || !stripePrice || !stripeProduct || !terms) return json({error:'Paid products require verified Stripe configuration and purchase terms before publishing.'},409);
      try { await verifyPrice(stripeClient(),stripeProduct,stripePrice,amount,currency,live); } catch { return json({error:'Stripe did not verify this one-off price, currency or product.'},409); }
    }
  }
  await transaction(async (execute) => {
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
  });
  return json({ok:true});
}

async function upload(request, admin) {
  if (Number(request.headers.get('content-length')) > 4_100_000) return json({error:'The maximum file size is 4 MB.'},413);
  const form = await request.formData();
  const slug = form.get('slug');
  const kind = form.get('kind');
  const file = form.get('file');
  const [product] = safeSlug(slug) ? await query('SELECT slug FROM education_products WHERE slug=$1',[slug]) : [];
  if (!product || !file?.size || file.size > 4_000_000 || !['publication','cover','sample'].includes(kind)) return json({error:'Choose a product and a supported file no larger than 4 MB.'},400);
  const bytes = Buffer.from(await file.arrayBuffer());
  if (kind==='publication') {
    if (slug===FREE_GUIDE) return json({error:'The Free Information Guide uses the existing approved challenge artwork.'},409);
    const edition=text(form.get('edition'),80);
    if (!edition || bytes.toString('ascii',0,5)!=='%PDF-') return json({error:'Choose a valid PDF and enter an edition.'},400);
    let doc;
    try { doc=await PDFDocument.load(bytes); } catch { return json({error:'The PDF could not be opened.'},400); }
    if (doc.getPageCount()<1 || doc.getPageCount()>400 || doc.getPages().some((page) => Math.min(page.getWidth(),page.getHeight())<10 || Math.max(page.getWidth(),page.getHeight())>10000)) return json({error:'The PDF has unsupported page dimensions or page count.'},400);
    const digest=createHash('sha256').update(bytes).digest('hex');
    const key=`original/${slug}/${digest}`;
    await publications().set(key,bytes);
    await transaction(async (execute) => {
      await execute(`INSERT INTO education_versions(product,edition,asset_key,sha256,page_count,uploaded_by,changes,published_at) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,[slug,edition,key,digest,doc.getPageCount(),admin,text(form.get('changes'),4000),date(form.get('published_at'))]);
      await audit(execute,admin,'publication_uploaded',slug,{edition});
    });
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
      if (action==='grants') return json({grants:await query(`SELECT e.id,e.user_id,e.product,e.granted_at,e.expires_at,e.revoked_at,e.granted_by,e.reason,l.reference,p.display_name FROM education_entitlements e JOIN education_licences l USING(user_id,product) JOIN profiles p ON p.id=e.user_id WHERE e.source='complimentary' AND ($1='' OR e.user_id=$1) ORDER BY e.granted_at DESC LIMIT 200`,[search])});
      const [products,categories,versions,tiers,benefits,navigation,campaigns]=await Promise.all([
        query(`SELECT p.*,price.amount,price.currency,price.stripe_product,price.stripe_price FROM education_products p LEFT JOIN education_prices price ON price.product=p.slug AND price.active AND price.livemode=$1 ORDER BY p.position,p.title`,[live]),
        query('SELECT * FROM education_categories ORDER BY name'),query('SELECT id,product,edition,page_count,uploaded_at,published_at,uploaded_by,changes FROM education_versions ORDER BY uploaded_at DESC'),query('SELECT id,name FROM membership_tiers ORDER BY name'),query('SELECT * FROM education_membership_benefits'),query('SELECT links FROM education_navigation WHERE id=true'),query('SELECT * FROM education_campaigns ORDER BY priority DESC'),
      ]);
      return json({products,categories,versions,tiers,benefits,links:navigation[0]?.links,campaigns,checkout:canCheckout(deployment),sandbox:deployment==='deploy-preview' && canCheckout(deployment)});
    }
    if (request.method!=='POST') return json({error:'Method not allowed.'},405);
    if (!isSameOrigin(request)) return json({error:'Invalid origin.'},403);
    if (action==='upload') return await upload(request,user.id);
    const body=await request.json();
    if (action==='publish-guide-sandbox') {
      if (deployment!=='deploy-preview' || !canCheckout(deployment)) return json({error:'Publishing for a test purchase requires Stripe sandbox configuration in Deploy Preview.'},409);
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
      return await productSave({...guide,status:'published'},user.id,deployment);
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
      const result=await transaction(async (execute) => {
        const [version]=await execute(`SELECT v.id,p.updates_included FROM education_products p JOIN education_versions v ON v.product=p.slug WHERE p.slug=$1 AND p.complimentary AND v.published_at<=now() ORDER BY v.published_at DESC LIMIT 1`,[body.product]);
        const [member]=await execute('SELECT id FROM profiles WHERE id=$1',[body.member]);
        if (!version || !member) return false;
        const [entry]=await grant(execute,{userId:member.id,product:body.product,source:'complimentary',sourceRef:randomUUID(),version:version.id,updates:version.updates_included,actor:user.id,reason:text(body.reason,1000),expires});
        await audit(execute,user.id,'complimentary_granted',entry.id);
        return true;
      });
      if (!result) return json({error:'Member or eligible product not found.'},404);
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
