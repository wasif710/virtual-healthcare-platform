import 'dotenv/config';
import mongoose from 'mongoose';

async function main() {
  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });

    // Read raw records so schema defaults cannot hide missing fields.
    const counts = await mongoose.connection
      .collection('users')
      .aggregate([
        {
          $group: {
            _id: {
              $ifNull: ['$accountStatus', 'MISSING_OR_NULL'],
            },
            count: { $sum: 1 },
          },
        },
        {
          $sort: { _id: 1 },
        },
      ])
      .toArray();

    console.table(counts);
  } finally {
    await mongoose.disconnect();
  }
}

main().catch((error) => {
  console.error(`Status check failed: ${error.name}`);
  process.exitCode = 1;
});