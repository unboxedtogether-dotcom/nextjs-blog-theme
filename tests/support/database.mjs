// Every backend module opens its own connection pool to the throwaway database.
// Stopping the database while those pools hold idle connections raises
// "Connection terminated unexpectedly" after the tests have finished, so the
// pools are recorded here and closed first. Import this before any function.
import pg from 'pg';
import { NetlifyDB } from '@netlify/database-dev';

const pools = new Set();
pg.Pool = class extends pg.Pool {
  constructor(options) {
    super(options);
    pools.add(this);
  }
};

export class TestDatabase extends NetlifyDB {
  constructor() {
    super({ logger: () => {} });
  }

  async stop() {
    await Promise.all([...pools].map((pool) => pool.end()));
    pools.clear();
    await super.stop();
  }
}

// Marks a test account's email as verified, as signup confirmation does. An
// admin entry can only be claimed by an account with a verified email.
export const verifyEmail = (client, { sub, email, name }) => client.query(`
  INSERT INTO profiles (id, display_name, account_email, email_verified_at) VALUES ($1, $2, $3, NOW())
  ON CONFLICT (id) DO UPDATE SET email_verified_at = NOW()
`, [sub, name || 'Test account', email]);
