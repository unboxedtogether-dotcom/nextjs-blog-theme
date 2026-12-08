import { getDatabase } from '@netlify/database';
import { deliverQueuedEmails, queueEmail } from './_shared/email.mjs';
import { CHALLENGE_ID, addDays, milestones, ukToday } from '../../utils/barcode-challenge/schedule.mjs';

const db = getDatabase();

// Daily: queues one reminder on the day each weekly check-in and the final
// assessment opens, only for participants who opted in and have not paused
// reminder emails. Each reminder has a fixed idempotency key, so it can
// never be sent twice. Nothing is sent until email delivery is configured.
export default async function challengeReminders() {
  const today = ukToday();
  const due = milestones.filter((item) => item.day > 0).map((item) => ({ ...item, start: addDays(today, -(item.day - 1)) }));
  const rows = await db.sql`
    SELECT c.user_id, c.start_date::text AS start_date, p.display_name, p.account_email
    FROM challenge_participants c JOIN profiles p ON p.id = c.user_id
    WHERE c.challenge_id = ${CHALLENGE_ID} AND c.reminders_opt_in AND c.status IN ('scheduled', 'active')
      AND c.start_date = ANY(${due.map((item) => item.start)}::date[])
      AND p.reminder_emails_paused_at IS NULL AND p.account_email IS NOT NULL
  `;
  const ids = [];
  for (const row of rows) {
    const milestone = due.find((item) => item.start === row.start_date);
    if (!milestone) continue;
    if (milestone.key === 'final') {
      const [done] = await db.sql`SELECT 1 FROM challenge_responses WHERE user_id = ${row.user_id} AND challenge_id = ${CHALLENGE_ID} AND response_type = 'final_assessment'`;
      if (done) continue;
    }
    const id = await queueEmail({
      kind: 'challenge_reminder', to: row.account_email, userId: row.user_id, requestedBy: 'system',
      idempotencyKey: `challenge:${CHALLENGE_ID}:${row.user_id}:${row.start_date}:${milestone.key}`,
      payload: { firstName: (row.display_name || '').split(' ')[0], label: milestone.label, day: milestone.day },
      context: { challenge: CHALLENGE_ID, milestone: milestone.key },
    });
    if (id) ids.push(id);
  }
  const delivery = ids.length ? await deliverQueuedEmails({ ids }).catch((error) => ({ error: error.message })) : null;
  console.log('Challenge reminders', JSON.stringify({ queued: ids.length, delivery }));
}

export const config = { schedule: '0 8 * * *' };
