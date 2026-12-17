import 'dotenv/config';
import argon2 from 'argon2';
import { closePostgres, connectPostgres, postgresTransaction } from '../src/config/postgres.js';
import { seedCommitteeFixtures } from './committee-fixtures.js';
import { validateDemoDatabase } from './postgres-demo-target.js';

const dryRun = process.argv.includes('--dry-run');
const rollback = new Error('Demo seed dry run.');

try {
  if (process.argv.slice(2).some((argument) => argument !== '--dry-run')) {
    throw new Error('Usage: npm run seed:demo -- [--dry-run]');
  }
  const { DEMO_DATABASE_URL, NODE_ENV, VHP_DEMO_PASSWORD } = process.env;
  const database = validateDemoDatabase(DEMO_DATABASE_URL, NODE_ENV);
  if (!VHP_DEMO_PASSWORD || VHP_DEMO_PASSWORD.length < 12 || VHP_DEMO_PASSWORD.length > 17) {
    throw new Error('Set VHP_DEMO_PASSWORD to a disposable password of 12–17 characters.');
  }
  await connectPostgres(DEMO_DATABASE_URL);
  const passwordHash = await argon2.hash(VHP_DEMO_PASSWORD);
  const fiveMinutes = 5 * 60 * 1000;
  const anchor = new Date(Math.floor(Date.now() / fiveMinutes) * fiveMinutes);
  await postgresTransaction(async (query) => {
    await query('LOCK TABLE vph.users IN SHARE ROW EXCLUSIVE MODE');
    const { rows: [target] } = await query('SELECT current_database() AS name, EXISTS (SELECT 1 FROM vph.users) AS populated');
    if (target.name !== database || target.populated) throw new Error('Demo seeding requires an empty initialized database.');
    await seedCommitteeFixtures(query, { admin: passwordHash, doctor: passwordHash, patient: passwordHash }, anchor);
    if (dryRun) throw rollback;
  });
  console.log('Created fictional committee records in ' + database + '.');
} catch (error) {
  if (error === rollback) {
    console.log('Demo fixtures validated. The transaction was rolled back.');
  } else {
    console.error('Demo seed failed: ' + (error.code || error.cause?.code || error.message));
    process.exitCode = 1;
  }
} finally {
  await closePostgres();
}
