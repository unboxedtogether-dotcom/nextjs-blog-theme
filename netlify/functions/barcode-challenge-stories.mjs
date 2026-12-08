import { getDatabase } from '@netlify/database';
import { CHALLENGE_ID } from '../../utils/barcode-challenge/schedule.mjs';

const db = getDatabase();

// Public: only testimonials the member agreed to publish AND an admin approved.
// Returns the text and the name the member chose to show, nothing else.
export default async function stories() {
  const rows = await db.sql`
    SELECT id, body, display_name FROM challenge_testimonials
    WHERE challenge_id = ${CHALLENGE_ID} AND status = 'approved' AND publish_consent
    ORDER BY reviewed_at DESC NULLS LAST LIMIT 12
  `;
  return Response.json({ stories: rows.map((row) => ({ id: row.id, body: row.body, displayName: row.display_name })) }, { headers: { 'Cache-Control': 'public, max-age=300' } });
}

export const config = { path: '/api/barcode-challenge/stories' };
