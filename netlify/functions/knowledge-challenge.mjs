import { randomBytes } from 'node:crypto';
import { getUser, verifyRequestOrigin } from '@netlify/identity';
import { privateHandler } from './_shared/private-handler.mjs';
import { authoriseAdmin, ensureProfile } from './_shared/member-access.mjs';
import { headers, json, knowledgeEnabled, notFound } from './_shared/knowledge/gate.mjs';
import { bankStatus, ensureDemoBank, refreshSheet } from './_shared/knowledge/bank.mjs';
import { buildCertificate, supportedName } from './_shared/knowledge/certificate.mjs';
import {
  PlayError, answer, claimProgress, cleanName, createFriendLink, findPlayer, friendInfo, getCertificate, getRound, issueCertificate, openFriendLink, receipt, reviewRound, startRound, summary,
} from './_shared/knowledge/play.mjs';

// Playing The Knowledge Challenge, on previews only.
//
//   demo      fictional questions, open to anyone with the preview link
//   approved  real questions with all three approvals, team only for now
//   draft     real questions still being reviewed, team only
//
// Who may use the real questions is decided from the verified session and the
// admin allowlist. Nothing in the address or the request can grant it.

const COOKIE = 'kc_demo';
const isUuid = (value) => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const readCookie = (request) => /(?:^|;\s*)kc_demo=([A-Za-z0-9_-]{43})(?:;|$)/.exec(request.headers.get('cookie') || '')?.[1] || null;

async function requireTeam() {
  const user = await getUser();
  if (!user) throw new PlayError(401, 'sign_in', 'Sign in with your team account to use the real questions.');
  const role = await authoriseAdmin(user);
  if (!role) throw new PlayError(403, 'team_only', 'The real questions are open to the Unboxed Together team only while they are being reviewed.');
  return { user, role };
}

async function resolve(request, input) {
  const bank = ['demo', 'approved', 'draft'].includes(input.bank) ? input.bank : 'demo';
  const persona = bank === 'draft' || input.view === 'member' ? 'member' : 'visitor';
  if (bank === 'demo') {
    await ensureDemoBank();
    const token = readCookie(request) || randomBytes(32).toString('base64url');
    const cookie = { 'Set-Cookie': `${COOKIE}=${token}; Path=/api/knowledge-challenge; Max-Age=2592000; HttpOnly; Secure; SameSite=Lax` };
    return { bank, persona, cookie, player: (view = persona, create = true) => findPlayer({ bank, persona: view, token, create }) };
  }
  const { user, role } = await requireTeam();
  await ensureProfile(user);
  return { bank, persona, role, cookie: {}, player: (view = persona, create = true) => findPlayer({ bank, persona: view, userId: user.id, create }) };
}

const pdf = (bytes, name) => new Response(bytes, { headers: { ...headers, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${name}"` } });

async function checkedName(value) {
  const name = cleanName(value);
  if (!name || name.length > 80) throw new PlayError(422, 'name', 'Enter the name to print, up to 80 characters.');
  if (!await supportedName(name)) throw new PlayError(422, 'name', 'Our certificate lettering does not include some of those characters yet. Please use Latin, Greek or Cyrillic letters.');
  return name;
}

async function knowledgeChallenge(request, context) {
  if (!knowledgeEnabled(request, context)) return notFound();
  const url = new URL(request.url);
  const action = url.pathname.replace(/\/+$/, '').split('/').pop();
  const post = request.method === 'POST';
  if (!post && request.method !== 'GET') return json({ error: 'Method not allowed.' }, 405);
  if (post) verifyRequestOrigin(request);
  const input = post ? await request.json().catch(() => ({})) || {} : Object.fromEntries(url.searchParams);

  try {
    // Says which question sets this person may open. Never an error.
    if (action === 'access' && !post) {
      const user = await getUser();
      const role = user ? await authoriseAdmin(user) : false;
      if (!role) return json({ team: false, signedIn: Boolean(user) });
      await refreshSheet();
      const { status, totals, lastSuccessAt, mode, stale, lastError } = await bankStatus();
      return json({ team: true, signedIn: true, role, sheet: { status, totals, lastSuccessAt, mode, stale, failed: Boolean(lastError) } });
    }
    // A fixed sample. It reads no player record and creates nothing.
    if (action === 'sample-certificate' && !post) {
      const name = await checkedName(url.searchParams.get('name') || 'Alex Example');
      return pdf(await buildCertificate({ name, completedAt: new Date('2027-01-31T12:00:00Z'), number: 'DEMO-2027-SAMPLE01', sample: true }), 'sample-knowledge-challenge-certificate.pdf');
    }

    const who = await resolve(request, input);
    const reply = (body, status = 200) => json(body, status, who.cookie);
    if (!post && ['round', 'review', 'receipt'].includes(action) && !isUuid(input.id)) throw new PlayError(404, 'round', 'That round could not be found.');
    const requestId = isUuid(input.requestId) ? input.requestId : null;

    if (action === 'summary' && !post) {
      if (who.bank !== 'demo') await refreshSheet();
      return reply(await summary(await who.player(), { showGaps: Boolean(who.role) || who.bank === 'demo' }));
    }
    if (action === 'start' && post) {
      if (!requestId) throw new PlayError(422, 'request', 'Please reload the page and try again.');
      if (who.bank !== 'demo') await refreshSheet();
      const player = await who.player();
      const id = await startRound(player, { mode: input.mode, level: Number(input.level) || null, batch: /^L\d\d-B\d\d$/.test(input.batch || '') ? input.batch : null, categories: input.categories, token: input.token, requestId });
      return reply(await getRound(player, id));
    }
    if (action === 'round' && !post) return reply(await getRound(await who.player(), input.id));
    if (action === 'answer' && post) {
      if (!isUuid(input.id)) throw new PlayError(404, 'round', 'That round could not be found.');
      return reply(await answer(await who.player(), { id: input.id, position: Number(input.position), v: input.v, choice: input.choice }));
    }
    if (action === 'review' && !post) return reply(await reviewRound(await who.player(), input.id));
    if (action === 'receipt' && !post) return reply(await receipt(await who.player(), input.id));
    if (action === 'claim' && post) return reply(await claimProgress(await who.player('visitor', false), await who.player('member')));
    if (action === 'friend-link' && post) {
      if (!isUuid(input.id)) throw new PlayError(404, 'round', 'That round could not be found.');
      return reply(await createFriendLink(await who.player(), input.id));
    }
    if (action === 'friend' && post) {
      const link = await openFriendLink(input.token);
      // A link to real questions works only for the team. Anyone else gets the
      // same answer as for a link that does not exist.
      if (link.bank !== who.bank) {
        if (link.bank === 'demo') return reply({ bank: 'demo' });
        await requireTeam().catch(() => { throw new PlayError(404, 'friend', 'This challenge link has expired or is not available.'); });
        return reply({ bank: link.bank });
      }
      return reply({ bank: link.bank, ...await friendInfo(await who.player(), link) });
    }
    if (action === 'certificate') {
      const player = await who.player();
      if (post) return reply(await issueCertificate(player, await checkedName(input.name), { sample: true }));
      const award = await getCertificate(player);
      if (!award) throw new PlayError(404, 'certificate', 'Your certificate has not been issued yet.');
      return pdf(await buildCertificate(award), 'knowledge-challenge-certificate.pdf');
    }
    return notFound();
  } catch (error) {
    if (error?.name === 'PlayError') return json({ error: error.message, code: error.code, ...error.extra }, error.status);
    throw error;
  }
}

export default privateHandler('Knowledge Challenge', knowledgeChallenge);

export const config = {
  path: '/api/knowledge-challenge/:action',
  rateLimit: { windowLimit: 240, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
