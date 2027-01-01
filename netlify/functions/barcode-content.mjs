import { privateHandler } from './_shared/private-handler.mjs';
import { privateHeaders, requireParticipant } from './_shared/access.mjs';
import { loadSection } from './_shared/challenge-content/sections.mjs';

// The full challenge content, one section at a time, for confirmed
// participants. This is the only way that content leaves the server.
async function barcodeContent(request) {
  if (request.method !== 'GET') return Response.json({ error: 'Method not allowed.' }, { status: 405, headers: { ...privateHeaders, Allow: 'GET' } });
  const access = await requireParticipant({ allowPreview: true });
  if (access.response) return access.response;
  const section = loadSection(new URL(request.url).searchParams.get('section') || '');
  if (!section) return Response.json({ error: 'That part of the challenge could not be found.' }, { status: 404, headers: privateHeaders });
  return Response.json({ ...section, preview: access.preview }, { headers: privateHeaders });
}

export default privateHandler('Barcode Challenge content', barcodeContent);

export const config = { path: '/api/barcode-challenge/content' };
