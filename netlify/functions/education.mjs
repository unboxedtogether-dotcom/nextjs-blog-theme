import { FOOD_GUIDE } from './_shared/food-intelligence-price.mjs';
import { getUser } from '@netlify/identity';
import { authoriseAdmin, ensureProfile,withMemberAccess } from './_shared/member-access.mjs';
import { addFreeChallengeGuide, approvedBytes, audit, canCheckout, catalogueJoins, catalogueProjection,deployContext, eligible, FREE_GUIDE, PAID_GUIDE, grant, isSameOrigin, json, liveCheckoutEnabled, privateHeaders, publications, publicProduct, query, safeSlug, syncBenefits, transaction, uuid } from './_shared/education.mjs';
import { isVerified, requireParticipant, requireVerifiedMember } from './_shared/access.mjs';
import { buildGuide } from './barcode-guide.mjs';
import { ensureSandboxCatalogue } from './_shared/sandbox-catalogue.mjs';

const images = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const assetType = (key) => Object.keys(images).find((type) => key.endsWith(`.${images[type]}`));
const orderProjection = `o.id,o.state,o.livemode,o.receipt_url,o.created_at,o.paid_at,o.refunded,i.title,i.amount,i.currency,i.product`;
const libraryProjection = `p.slug,p.title,p.author,p.summary,p.online,p.downloadable,p.printable,p.format,p.cover_key IS NOT NULL AS has_cover,c.name AS category_name`;

async function cardOwnership(user, cards) {
  if (!user || !cards.length) return cards;
  const versions = await query(`${eligible} SELECT DISTINCT product,source FROM eligible_versions`, [user.id]);
  return cards.map((card) => ({ ...card, access: versions.filter((version) => version.product === card.slug).map((version) => version.source) }));
}

async function versionAccess(userId, slug, version) {
  const [access] = await query(`${eligible} SELECT e.*,p.title,p.online,p.downloadable,p.printable,p.watermark,l.reference
    FROM eligible_versions e JOIN education_products p ON p.slug=e.product JOIN education_licences l ON l.product=e.product AND l.user_id=$1
    WHERE e.product=$2 AND ($3::uuid IS NULL OR e.version_id=$3) ORDER BY e.published_at DESC,(e.source='free') LIMIT 1`, [userId,slug,version]);
  return access;
}

async function reader(request, user, slug, action, url) {
  const version = url.searchParams.get('version');
  if (version && !uuid(version)) return json({ error: 'Invalid edition.' }, 400);
  const preview = url.searchParams.get('preview') === '1' && Boolean(await authoriseAdmin(user));
  const access = preview ? (await query(`SELECT v.*,v.id AS version_id,p.title,p.online,p.downloadable,p.printable,p.watermark
    FROM education_versions v JOIN education_products p ON p.slug=v.product WHERE v.product=$1 AND ($2::uuid IS NULL OR v.id=$2) ORDER BY uploaded_at DESC LIMIT 1`, [slug,version]))[0] : await versionAccess(user.id, slug, version);
  // Free resources need a confirmed email address; paid and granted ones do not.
  if (!access || (!preview && access.source === 'free' && !await isVerified(user))) {
    if (action === 'page' || action === 'download') await audit(query,user.id,'reader_denied',slug);
    return json({ error: 'This edition is not available in your library.' }, 403);
  }
  const page = Number(url.searchParams.get('page'));
  if (action === 'page' || action === 'save') {
    if (!Number.isInteger(page) || page < 1 || page > access.page_count || !access.online) return json({ error: 'Page not available.' }, 404);
  }
  if (action === 'save' && request.method === 'POST' && !preview) {
    const body = await request.json();
    await withMemberAccess(user.id,async (execute) => {
      if (typeof body.note === 'string' || typeof body.bookmarked === 'boolean') {
        await execute(`INSERT INTO education_reader_marks (user_id,version_id,page,note,bookmarked) VALUES($1,$2,$3,coalesce($4,''),coalesce($5,false))
          ON CONFLICT(user_id,version_id,page) DO UPDATE SET note=coalesce($4,education_reader_marks.note),bookmarked=coalesce($5,education_reader_marks.bookmarked)`,
        [user.id,access.version_id,page,typeof body.note === 'string' ? body.note.slice(0,8000) : null,typeof body.bookmarked === 'boolean' ? body.bookmarked : null]);
      } else {
        await execute(`INSERT INTO education_reader_state(user_id,version_id,page,furthest) VALUES($1,$2,$3,$3)
          ON CONFLICT(user_id,version_id) DO UPDATE SET page=EXCLUDED.page,furthest=greatest(education_reader_state.furthest,EXCLUDED.furthest),updated_at=now()`, [user.id,access.version_id,page]);
      }
    });
    return json({ ok: true });
  }
  if (request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  if (!['download','page','reader'].includes(action)) return json({ error: 'Not found.' }, 404);
  if (action === 'download' && (!access.downloadable || preview)) return json({ error: 'This guide is available for online reading only.' }, 403);
  if (action !== 'download' && !access.online) return json({ error: 'Online reading is not available for this publication.' }, 403);
  if (action === 'page' || action === 'download' || action === 'reader') {
    const [limit] = await query(`INSERT INTO education_reader_limits(user_id,bucket,requests) VALUES($1,floor(extract(epoch FROM now())/60),1)
      ON CONFLICT(user_id) DO UPDATE SET requests=CASE WHEN education_reader_limits.bucket=EXCLUDED.bucket THEN least(education_reader_limits.requests+1,26) ELSE 1 END,bucket=EXCLUDED.bucket RETURNING requests`, [user.id]);
    if (limit.requests > 25) {
      if (limit.requests === 26) await query(`INSERT INTO education_audit (actor,action,resource) SELECT $1,'reader_rate_limited',$2 WHERE NOT EXISTS (SELECT 1 FROM education_audit WHERE actor=$1 AND action='reader_rate_limited' AND created_at > now()-interval '1 minute')`, [user.id,slug]);
      return json({ error: 'Too many page requests. Please wait a minute and try again.' }, 429);
    }
  }
  const [asset] = await query('SELECT * FROM education_versions WHERE id=$1', [access.version_id]);
  const bytes = asset.asset_key === 'builtin-free' ? await buildGuide(asset.edition) : await approvedBytes(asset);
  if (!bytes) return json({ error: 'Publication file unavailable. Please contact support.' }, 503);
  if (action === 'download') return new Response(bytes, { headers: { ...privateHeaders, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${slug}.pdf"` } });
  const { contentsOf, openPublication, renderPublicationPage } = await import('./_shared/publication-render.mjs');
  const document = await openPublication(bytes);
  try {
    if (action === 'page') return json(await renderPublicationPage(document,page,access.watermark ? access.reference || 'ADMIN PREVIEW' : null));
    const [[state,marks],contents] = await Promise.all([
      preview ? [null,[]] : withMemberAccess(user.id,async (execute) => {
        const [position]=await execute('SELECT page,furthest FROM education_reader_state WHERE user_id=$1 AND version_id=$2', [user.id,access.version_id]);
        const marks=await execute(`SELECT page,bookmarked,note FROM education_reader_marks WHERE user_id=$1 AND version_id=$2 AND (bookmarked OR note<>'') ORDER BY page`, [user.id,access.version_id]);
        return [position,marks];
      }),
      contentsOf(document),
    ]);
    return json({ title:access.title, edition:access.edition, version:access.version_id, pages:access.page_count, printable:access.printable, downloadable:access.downloadable && !preview, contents, state, marks, preview });
  } finally {
    await document.loadingTask.destroy();
  }
}

export default async function education(request,context) {
  try {
    const url = new URL(request.url);
    const [, , , resource, slug, action] = url.pathname.split('/');
    const deployment=deployContext(context);
    const live=liveCheckoutEnabled(deployment);
    if (!['GET','POST'].includes(request.method)) return json({ error: 'Method not allowed.' },405);
    if (request.method === 'POST' && !isSameOrigin(request)) return json({ error: 'Invalid origin.' },403);
    if (resource === 'navigation' && request.method === 'GET') {
      const [navigation] = await query('SELECT links FROM education_navigation WHERE id=true');
      const publicSlugs = navigation ? new Set((await query(`SELECT slug FROM education_products p WHERE ${publicProduct}`)).map((product) => `/education/${product.slug}`)) : new Set();
      const links=navigation?.links.filter((link) => !link.href.startsWith('/education/') || publicSlugs.has(link.href));
      return Response.json({ links:links || null }, { headers: { 'Cache-Control': 'public, max-age=30' } });
    }
    if (['catalogue','promotion','publication'].includes(resource)) await ensureSandboxCatalogue(deployment);
    const user = await getUser();
    if (resource === 'catalogue' && request.method === 'GET' && (!slug || safeSlug(slug))) {
      const previewSlugs = ['deploy-preview', 'branch-deploy', 'dev'].includes(deployment) ? [PAID_GUIDE,FOOD_GUIDE] : [];
      if (action === 'cover' || action === 'sample') {
        const [product] = await query(`SELECT p.cover_key,p.sample_key,p.preview_enabled,p.status,${publicProduct} AS visible FROM education_products p WHERE p.slug=$1`,[slug]);
        const previewCover = action === 'cover' && previewSlugs.includes(slug) && product?.status === 'draft';
        const allowed = product?.visible || previewCover || (product && user && ((await versionAccess(user.id,slug,null)) || await authoriseAdmin(user)));
        const key = allowed && (action === 'cover' ? product.cover_key : product.visible && product.preview_enabled && product.sample_key);
        const type = key && assetType(key);
        const bytes = type && await publications().get(key,{ type:'arrayBuffer' });
        if (!bytes) return json({ error:'Artwork not available.' },404);
        return new Response(bytes,{ headers:{ ...privateHeaders,'Content-Type':type } });
      }
      const cards = await query(`SELECT ${catalogueProjection},p.status='draft' AS preview_only
        FROM education_products p ${catalogueJoins}
        WHERE (${publicProduct} OR (p.slug=ANY($3::text[]) AND p.status='draft')) AND ($2::text IS NULL OR p.slug=$2)
        ORDER BY p.featured DESC,p.position,p.title`, [live,slug || null,previewSlugs]);
      for (const card of cards) {
        if (card.preview_only) {
          card.payment_configured = false;
          card.has_sample = false;
        }
      }
      return json({ products:await cardOwnership(user,cards), checkout:canCheckout(deployment), live, signedIn:Boolean(user) });
    }
    if (resource === 'promotion' && request.method === 'GET') {
      if (!canCheckout(deployment) || (url.searchParams.get('viewer')==='member' && !user)) return json({ campaign:null });
      const path = url.searchParams.get('path') || '/';
      const campaigns = await query(`SELECT ${catalogueProjection},b.id AS campaign_id,b.headline,b.description AS promotion_description
        FROM education_campaigns b JOIN education_products p ON p.slug=b.product ${catalogueJoins}
        WHERE ${publicProduct} AND price.stripe_price IS NOT NULL AND v.id IS NOT NULL AND b.enabled AND (b.starts_at IS NULL OR b.starts_at<=now())
        AND (b.ends_at IS NULL OR b.ends_at>now()) AND (b.audience='all' OR b.audience=$2) AND (cardinality(b.paths)=0 OR $3=ANY(b.paths))
        ORDER BY b.priority DESC,b.id`, [live,user ? 'members' : 'guests',path]);
      return json({ campaign:(await cardOwnership(user,campaigns)).find((campaign) => !campaign.access?.length) || null });
    }
    if (!user) return json({ error:'Please log in.' },401);
    await ensureProfile(user);
    if (resource === 'library' && request.method === 'GET') {
      const items = await query(`${eligible} SELECT ${libraryProjection},versions.list
        FROM education_products p JOIN education_categories c ON c.slug=p.category JOIN LATERAL (
          SELECT jsonb_agg(to_jsonb(entries) ORDER BY entries.published_at DESC) AS list FROM (
            SELECT e.version_id,e.edition,e.page_count,e.published_at,e.changes,min(e.granted_at) AS date_added,
              array_agg(DISTINCT e.source) AS sources,coalesce(s.page,1) AS page,coalesce(s.furthest,0) AS furthest
            FROM eligible_versions e LEFT JOIN education_reader_state s ON s.version_id=e.version_id AND s.user_id=$1
            WHERE e.product=p.slug GROUP BY e.version_id,e.edition,e.page_count,e.published_at,e.changes,s.page,s.furthest
          ) entries
        ) versions ON versions.list IS NOT NULL ORDER BY (versions.list->0->>'date_added') DESC`, [user.id]);
      return json({ items });
    }
    if (resource === 'purchases' && request.method === 'GET') {
      const orders = await query(`SELECT ${orderProjection} FROM education_orders o JOIN education_order_items i ON i.order_id=o.id WHERE o.user_id=$1 ORDER BY o.created_at DESC LIMIT 200`,[user.id]);
      return json({ orders });
    }
    if (resource === 'claim' && safeSlug(slug) && request.method === 'POST') {
      if (slug === FREE_GUIDE) {
        const access = await requireParticipant();
        if (access.need === 'join' || access.need === 'rejoin') return json({ join:'/barcode-challenge#join',need:access.need },409);
        if (access.response) return access.response;
        await addFreeChallengeGuide(user.id);
        return json({ ok:true });
      }
      const member = await requireVerifiedMember();
      if (member.response) return member.response;
      const claimed = await transaction(async (execute) => {
        const [version] = await execute(`SELECT v.id,p.updates_included FROM education_products p JOIN education_versions v ON v.product=p.slug WHERE p.slug=$1 AND ${publicProduct} AND p.price_type='free' AND v.published_at <= now() ORDER BY v.published_at DESC LIMIT 1`,[slug]);
        if (!version) return false;
        await grant(execute,{ userId:user.id,product:slug,source:'free',sourceRef:'catalogue',version:version.id,updates:version.updates_included });
        return true;
      });
      return claimed ? json({ ok:true }) : json({ error:'Resource not available.' },404);
    }
    if (resource === 'publication' && safeSlug(slug)) {
      await syncBenefits(user.id);
      return await reader(request,user,slug,action,url);
    }
    return json({ error:'Not found.' },404);
  } catch (error) {
    console.error('Education request failed', /^[A-Z0-9_]{2,30}$/.test(error?.code || '') ? error.code : 'SERVICE_ERROR');
    return json({ error:'Education resources are temporarily unavailable.' },503);
  }
}

export const config = { path:'/api/education/*' };
