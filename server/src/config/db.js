import mongoose from 'mongoose';

export async function connectDatabase() {
  const databaseUri = process.env.MONGODB_URI;

  if (!databaseUri) {
    throw new Error('MONGODB_URI is missing from server/.env');
  }

  // Fail clearly instead of queuing requests while disconnected.
  mongoose.set('bufferCommands', false);

  await mongoose.connect(databaseUri, {
    serverSelectionTimeoutMS: 5000,
  });

  console.log('MongoDB connected successfully.');
}