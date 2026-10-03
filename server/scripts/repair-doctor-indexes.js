import 'dotenv/config';
import mongoose from 'mongoose';

async function repairDoctorIndexes() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const profiles = mongoose.connection.collection('doctorprofiles');

    // Check stored records before changing any index.
    const invalidOwners = await profiles.countDocuments({
      $expr: {
        $ne: [{ $type: '$user' }, 'objectId'],
      },
    });

    const duplicateOwners = await profiles
      .aggregate([
        { $match: { user: { $type: 'objectId' } } },
        {
          $group: {
            _id: '$user',
            count: { $sum: 1 },
          },
        },
        { $match: { count: { $gt: 1 } } },
        { $count: 'groups' },
      ])
      .toArray();

    const duplicateCount = duplicateOwners[0]?.groups || 0;

    console.log('Profiles with missing or invalid user:', invalidOwners);
    console.log('Users with multiple profiles:', duplicateCount);

    if (invalidOwners > 0 || duplicateCount > 0) {
      console.log(
        'STOPPED: Existing records need review before indexes can be repaired.',
      );
      console.log('No records or indexes were changed.');
      process.exitCode = 1;
      return;
    }

    const indexes = await profiles.indexes();
    const oldIndex = indexes.find((index) => index.name === 'doctor_1');

    if (
      oldIndex &&
      (
        oldIndex.key.doctor !== 1 ||
        Object.keys(oldIndex.key).length !== 1 ||
        oldIndex.unique !== true
      )
    ) {
      throw new Error(
        'The doctor_1 index has an unexpected definition. No changes made.',
      );
    }

    // Enforce the current ownership rule before removing the old index.
    await profiles.createIndex(
      { user: 1 },
      { name: 'user_1', unique: true },
    );

    console.log('Confirmed: unique user_1 index.');

    if (oldIndex) {
      await profiles.dropIndex('doctor_1');
      console.log('Removed: obsolete doctor_1 index.');
    } else {
      console.log('The obsolete doctor_1 index is already absent.');
    }

    console.log('Doctor profile index repair completed.');
    console.log('No application records were deleted or modified.');
  } catch (error) {
    console.error('Repair failed:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

await repairDoctorIndexes();