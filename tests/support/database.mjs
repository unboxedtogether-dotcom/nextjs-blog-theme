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
