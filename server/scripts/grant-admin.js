import 'dotenv/config';
import mongoose from 'mongoose';
import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';

import { connectDatabase } from '../src/config/db.js';
import User from '../src/models/User.js';

async function main() {
  const terminal = createInterface({
    input: stdin,
    output: stdout,
  });

  try {
    const email = (
      await terminal.question('Existing account email: ')
    )
      .trim()
      .toLowerCase();

    if (!email) {
      console.log('No email entered. Nothing changed.');
      return;
    }

    await connectDatabase();

    const user = await User.findOne({ email });

    if (!user) {
      console.log(
        'Account not found. Register through the website first.',
      );
      return;
    }

    if (user.accountStatus !== 'active') {
      console.log(
        'This account is not active. Admin access was not granted.',
      );
      return;
    }

    if (user.roles.includes('admin')) {
      console.log('This account already has admin access.');
      return;
    }

    console.log(`\nAccount: ${user.fullName}`);
    console.log(`Email: ${user.email}`);
    console.log(
      'This will grant administrator access and invalidate existing sessions.',
    );

    const confirmation = await terminal.question(
      'Type GRANT ADMIN to continue: ',
    );

    if (confirmation.trim() !== 'GRANT ADMIN') {
      console.log('Cancelled. Nothing changed.');
      return;
    }

    // Update the role and invalidate previous sessions atomically.
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: user._id,
        accountStatus: 'active',
        roles: { $ne: 'admin' },
      },
      {
        $addToSet: { roles: 'admin' },
        $inc: { sessionVersion: 1 },
      },
      {
        new: true,
        runValidators: true,
      },
    );

    if (!updatedUser) {
      console.log(
        'Account access changed during setup. Run the script again to check.',
      );
      return;
    }

    console.log('\nAdmin access granted successfully.');
    console.log('Refresh the website and log in again.');
  } finally {
    terminal.close();
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(`Admin setup failed: ${error.name}`);
  console.error('Check your MongoDB service and server/.env settings.');
  process.exitCode = 1;
});