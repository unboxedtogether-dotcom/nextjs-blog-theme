import { getDatabase } from '@netlify/database';

const db = getDatabase();
const owner = async (text, params = []) => (await db.pool.query(text, params)).rows;

// For the member’s own data download. Questions are named by ID only.
export async function exportKnowledge(userId) {
  const [attempts, progress, certificates] = await Promise.all([
    owner(`
      SELECT p.bank AS question_set, p.persona AS played_as, a.mode, a.level, a.status, a.score, a.total, a.passed, a.started_at, a.finished_at,
        (SELECT jsonb_agg(jsonb_build_object('question', i.question_id, 'topic', i.category, 'choice', i.choice, 'correct', i.correct, 'answered_at', i.answered_at) ORDER BY i.position) FROM kc_attempt_items i WHERE i.attempt_id = a.id AND i.choice IS NOT NULL) AS answers
      FROM kc_attempts a JOIN kc_players p ON p.id = a.player_id WHERE p.user_id = $1 ORDER BY a.started_at
    `, [userId]),
    owner('SELECT p.bank AS question_set, p.persona AS played_as, g.level, g.passed_at, g.best_score FROM kc_progress g JOIN kc_players p ON p.id = g.player_id WHERE p.user_id = $1 ORDER BY g.level', [userId]),
    owner('SELECT c.number, c.display_name, c.completed_at, c.issued_at, c.sample FROM kc_certificates c JOIN kc_players p ON p.id = c.player_id WHERE p.user_id = $1', [userId]),
  ]);
  return { rounds: attempts, levelsPassed: progress, certificates };
}
