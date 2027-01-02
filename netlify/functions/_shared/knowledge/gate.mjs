import { PREVIEW_CONTEXTS } from '../../../../utils/knowledge/config.mjs';

// The one switch for the whole feature. It is on only in a preview, and an
// unknown context counts as live. The live hostnames and a published deploy
// are refused as well, so a preview build can never serve it there.
const liveHosts = ['unboxedtogether.com', 'www.unboxedtogether.com', 'unboxedtogether.netlify.app', 'main--unboxedtogether.netlify.app'];
export const isLiveHost = (host) => liveHosts.includes(host.toLowerCase());

export function knowledgeEnabled(request, context) {
  const deploy = context?.deploy?.context || process.env.CONTEXT;
  if (!PREVIEW_CONTEXTS.includes(deploy) || context?.deploy?.published === true) return false;
  return !isLiveHost(new URL(request.url).hostname);
}

export const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie', 'X-Robots-Tag': 'noindex, nofollow', 'X-Content-Type-Options': 'nosniff' };
export const json = (body, status = 200, extra = {}) => Response.json(body, { status, headers: { ...headers, ...extra } });
export const notFound = () => json({ error: 'Not found.' }, 404);
