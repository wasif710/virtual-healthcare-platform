import 'dotenv/config';
import mongoose from 'mongoose';

const legacyIds = [
  '6a55c3344b9b27453202e695',
  '6a55cfdfa4157274c6a12a6a',
];

async function archiveLegacyProfiles() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);

    const db = mongoose.connection.db;
    const profiles = db.collection('doctorprofiles');
    const archive = db.collection('legacy_doctorprofiles_archive');
    const prepared = [];

    // Preserve the complete original records before removing anything.
    for (const value of legacyIds) {
      const id = new mongoose.Types.ObjectId(value);
      const profile = await profiles.findOne({ _id: id });
      const saved = await archive.findOne({ _id: id });

      if (!profile) {
        if (saved?.originalDocument) {
          console.log(`Already archived: ${value}`);
          continue;
        }

        throw new Error(`Record ${value} is missing without an archive.`);
      }

      // Stop if these records have changed since inspection.
      if (
        Object.hasOwn(profile, 'user') ||
        Object.hasOwn(profile, 'status') ||
        Object.hasOwn(profile, 'applicationVersion') ||
        !(profile.doctor instanceof mongoose.Types.ObjectId)
      ) {
        throw new Error(
          `Record ${value} no longer matches the inspected legacy format.`,
        );
      }

      if (!saved) {
        await archive.insertOne({
          _id: id,
          archivedAt: new Date(),
          reason: 'Legacy doctor profile without current application metadata.',
          originalDocument: profile,
        });
      }

      const backup = await archive.findOne({ _id: id });

      if (
        JSON.stringify(backup?.originalDocument) !== JSON.stringify(profile)
      ) {
        throw new Error(`Archive verification failed for ${value}.`);
      }

      prepared.push(profile);
      console.log(`Complete backup verified: ${value}`);
    }

    // All available records have verified backups at this point.
    for (const profile of prepared) {
      const current = await profiles.findOne({ _id: profile._id });

      if (JSON.stringify(current) !== JSON.stringify(profile)) {
        throw new Error(
          'A profile changed during archiving. Keep the backend stopped.',
        );
      }

      const result = await profiles.deleteOne({
        _id: profile._id,
        doctor: profile.doctor,
        user: { $exists: false },
        status: { $exists: false },
        applicationVersion: { $exists: false },
      });

      if (result.deletedCount !== 1) {
        throw new Error(
          `Could not remove archived profile ${profile._id.toString()}.`,
        );
      }

      console.log(`Moved to archive: ${profile._id.toString()}`);
    }

    console.log('Legacy profile archiving completed.');
    console.log('Original records are preserved in legacy_doctorprofiles_archive.');
    console.log('User accounts were not modified.');
  } catch (error) {
    console.error('Archiving stopped:', error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
}

await archiveLegacyProfiles();