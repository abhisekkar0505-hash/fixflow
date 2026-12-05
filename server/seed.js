require('dotenv').config();
const { connectDB, disconnectDB } = require('./config/db');
const { runSeed } = require('./utils/seedData');

(async () => {
  try {
    await connectDB();
    await runSeed({ silent: false });
    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('[Seed] Failed:', err);
    process.exit(1);
  }
})();
