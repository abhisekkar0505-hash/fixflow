require('dotenv').config();
const fs = require('fs');
const path = require('path');
const http = require('http');
const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const { Server } = require('socket.io');

const { connectDB } = require('./config/db');
const { JWT_SECRET } = require('./middleware/auth');
const { uploadsDir } = require('./middleware/upload');
const { runSeed } = require('./utils/seedData');
const User = require('./models/User');

const authRoutes = require('./routes/auth');
const serviceRoutes = require('./routes/services');
const bookingRoutes = require('./routes/bookings');
const adminRoutes = require('./routes/admin');
const demoRoutes = require('./routes/demo');

const app = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: true,
    credentials: true,
  },
});

app.set('io', io);

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve uploaded Before/After photos statically
app.use('/uploads', express.static(uploadsDir));

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'FixFlow API', timestamp: new Date().toISOString() });
});

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/services', serviceRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/demo', demoRoutes);

// Socket.io room binding per authenticated user + role + trade
io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token) {
      socket.user = null;
      return next();
    }
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = await User.findById(decoded.id).select('_id role tradeRole name');
    socket.user = user || null;
    return next();
  } catch {
    socket.user = null;
    return next();
  }
});

io.on('connection', (socket) => {
  if (socket.user) {
    socket.join(`user_${socket.user._id.toString()}`);
    socket.join(`role_${socket.user.role}`);
    if (socket.user.tradeRole && socket.user.tradeRole !== 'NONE') {
      socket.join(`trade_${socket.user.tradeRole}`);
    }
  }
});

// Single-Port Shareable Architecture: serve built React client (/client/dist)
const clientDistPath = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(clientDistPath)) {
  app.use(express.static(clientDistPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('FixFlow API is running. Build /client (`npm --prefix client run build`) to serve the frontend here.');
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

  server.listen(PORT, () => {
    console.log(`\n==================================================`);
    console.log(`  FixFlow Live Server running on port ${PORT}`);
    console.log(`  Local URL: http://localhost:${PORT}`);
    console.log(`==================================================\n`);
  });
}

startServer().catch((err) => {
  console.error('[FixFlow] Fatal startup error:', err);
  process.exit(1);
});
