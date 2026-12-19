import { getUser } from '@netlify/identity';
import { authoriseAdmin, notAllowlistedMessage } from './member-access.mjs';

export const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
export const json = (body, status = 200) => Response.json(body, { status, headers: noStore });

// Every team area endpoint starts here: a signed-in Identity user with the
// `admin` role AND an entry on the database admin allowlist. Moderators and
// members are refused on the server, whatever the browser shows.
export async function requireAdmin() {
  const user = await getUser();
  if (!user) return { response: json({ error: 'Please log in to continue.' }, 401) };
  const role = await authoriseAdmin(user);
  if (!role) return { response: json({ error: (user.roles || []).includes('admin') ? notAllowlistedMessage : 'You do not have access to this area.' }, 403) };
  return { user, role };
}
