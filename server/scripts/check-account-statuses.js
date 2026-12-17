import 'dotenv/config';
import { closePostgres, connectPostgres } from '../src/config/postgres.js';
import { accountCounts } from '../src/services/accountStore.js';

try {
  if (!await connectPostgres()) throw new Error('Configure DATABASE_URL.');
  console.table(await accountCounts());
} catch (error) {
  console.error('Status check failed', error.code || error.name);
  process.exitCode = 1;
} finally {
  await closePostgres();
}
