const express = require('express');
const User = require('../models/User');
const { signToken } = require('../middleware/auth');
const { runSeed } = require('../utils/seedData');

const router = express.Router();

// POST /api/demo/quick-login
router.post('/quick-login', async (req, res) => {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ message: 'Demo account email is required.' });
    }
    const user = await User.findOne({ email: email.toLowerCase().trim() });
    if (!user) {
      return res.status(404).json({ message: `Demo account ${email} not found. Try Reset Demo.` });
    }
    const obj = user.toObject();
    delete obj.password;
    const token = signToken(user);
    return res.json({ token, user: obj });
  } catch (err) {
    console.error('[Demo Quick Login Error]', err);
    return res.status(500).json({ message: 'Quick login failed' });
  }
});

// POST /api/demo/reset
router.post('/reset', async (req, res) => {
  try {
    const result = await runSeed({ silent: true });
    const io = req.app.get('io');
    if (io) {
      io.emit('demo_reset', { at: Date.now() });
    }
    return res.json({ message: 'Demo data reset to clean Jaipur seed state.', ...result });
  } catch (err) {
    console.error('[Demo Reset Error]', err);
    return res.status(500).json({ message: 'Failed to reset demo data' });
  }
});

module.exports = router;
