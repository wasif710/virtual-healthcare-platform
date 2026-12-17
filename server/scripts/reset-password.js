import 'dotenv/config';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import argon2 from 'argon2';
import { closePostgres, connectPostgres } from '../src/config/postgres.js';
import { findAccountByEmail, resetAccountPassword } from '../src/services/accountStore.js';

const terminal = createInterface({ input: stdin, output: stdout });

async function resetPassword() {
  const email = (await terminal.question('Existing account email: ')).trim().toLowerCase();
  if (!email) return;

  if (!(await connectPostgres())) throw new Error('PostgreSQL is required.');
  const user = await findAccountByEmail(email);

  if (!user || user.accountStatus !== 'active') {
    console.log('No active account matches that email.');
    return;
  }

  const { roles } = user;
  console.log(`Account: ${user.fullName} (${user.email})`);
  console.log(`Roles: ${roles.join(', ')}`);

  const confirmation = await terminal.question('Type RESET PASSWORD to continue: ');
  if (confirmation.trim() !== 'RESET PASSWORD') {
    console.log('Reset cancelled.');
    return;
  }

  const password = randomBytes(18).toString('base64url');
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  if (await resetAccountPassword(user, passwordHash)) {
    console.log(`New password: ${password}`);
  } else {
    console.log('Account changed during setup. Run the command again.');
  }
}

try {
  await resetPassword();
} catch (error) {
  console.error(`Password reset failed: ${error.name}`);
  process.exitCode = 1;
} finally {
  terminal.close();
  await closePostgres();
}