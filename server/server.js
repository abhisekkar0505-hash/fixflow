require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');

const { connectDB } = require('./config/db');
const { uploadsDir } = require('./middleware/upload');
const { runSeed } = require('./utils/seedData');
const User = require('./models/User');

const authRoutes = require('./routes/auth');
const serviceRoutes = require('./routes/services');
const bookingRoutes = require('./routes/bookings');
const adminRoutes = require('./routes/admin');
const demoRoutes = require('./routes/demo');

const app = express();

const ALLOWED_ORIGINS = new Set([
  'https://fixflow-homecare.netlify.app',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:4173',
  'http://127.0.0.1:4173',
  'http://localhost:3000',
  'http://localhost:5000',
]);

app.use(
  cors({
    origin(origin, callback) {
      if (!origin || ALLOWED_ORIGINS.has(origin) || /^https:\/\/[a-z0-9-]+--fixflow-homecare\.netlify\.app$/i.test(origin)) {
        return callback(null, true);
      }
      return callback(null, true);
    },
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  })
);

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve uploaded Before/After photos statically
app.use('/uploads', express.static(uploadsDir));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'FixFlow REST API', timestamp: new Date().toISOString() });
});

// HTTP REST API routes
app.use('/api/auth', authRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/demo', demoRoutes);

// Single-Port Shareable Architecture: serve built React client (/client/dist)
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('FixFlow HTTP REST API is running. Build /client (`npm --prefix client run build`) to serve the frontend here.');
  });
}

// Global error handler (including Multer file size/type errors)
app.use((err, _req, res, _next) => {
  console.error('[Server Error]', err);
  res.status(err.status || 400).json({ message: err.message || 'Internal server error' });
});

const PORT = Number(process.env.PORT) || 5000;

async function startServer() {
  await connectDB();

  // Auto-seed on first run if database is empty
  const userCount = await User.countDocuments();
  if (userCount === 0) {
    console.log('[FixFlow] Empty database detected — initializing Jaipur seed data...');
    await runSeed({ silent: false });
  }

  app.listen(PORT, () => {
    console.log(`\n==================================================`);
    console.log(`  FixFlow HTTP REST Server running on port ${PORT}`);
    console.log(`  Local URL: http://localhost:${PORT}`);
    console.log(`==================================================\n`);
  });
}

startServer().catch((err) => {
  console.error('[FixFlow] Fatal startup error:', err);
  process.exit(1);
});
