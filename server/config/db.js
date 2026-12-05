const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

let memoryServerInstance = null;

/**
 * Connects to MongoDB using MONGODB_URI or local 127.0.0.1:27017/fixflow.
 * If no external MongoDB server is reachable and no custom MONGODB_URI was forced,
 * automatically starts a persistent embedded MongoDB instance stored in /server/data/db
 * so accounts, bookings, messages, and photo metadata persist across restarts.
 */
async function connectDB() {
  const explicitUri = process.env.MONGODB_URI;
  const targetUri = explicitUri || 'mongodb://127.0.0.1:27017/fixflow';

  try {
    await mongoose.connect(targetUri, {
      serverSelectionTimeoutMS: explicitUri ? 8000 : 2500,
    });
    console.log(`[DB] Connected to MongoDB at ${targetUri}`);
    return { mode: 'external', uri: targetUri };
  } catch (err) {
    if (explicitUri) {
      console.error('[DB] Failed to connect to configured MONGODB_URI:', err.message);
      throw err;
    }

    console.log('[DB] Local mongod not detected on 127.0.0.1:27017. Starting persistent embedded MongoDB...');
    const { MongoMemoryServer } = require('mongodb-memory-server');
    const dbPath = path.join(__dirname, '..', 'data', 'db');
    fs.mkdirSync(dbPath, { recursive: true });

    memoryServerInstance = await MongoMemoryServer.create({
      instance: {
        dbPath,
        storageEngine: 'wiredTiger',
        dbName: 'fixflow',
      },
    });

    const memUri = memoryServerInstance.getUri('fixflow');
    await mongoose.connect(memUri);
    console.log(`[DB] Connected to persistent embedded MongoDB (${dbPath})`);
    return { mode: 'embedded', uri: memUri };
  }
}

async function disconnectDB() {
  await mongoose.disconnect();
  if (memoryServerInstance) {
    await memoryServerInstance.stop();
    memoryServerInstance = null;
  }
}

module.exports = { connectDB, disconnectDB };
