const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
require('dotenv').config();

const app = express();

app.use(cors({
  origin: (process.env.FRONTEND_URL || '*').replace(/\/+$/, ''),
  methods: ['GET', 'POST', 'PUT', 'DELETE'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '10mb' }));

// Connect to MongoDB and seed users — returns a promise
let dbReady = null;
const connectDB = () => {
  if (dbReady) return dbReady;
  dbReady = (async () => {
    await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/bvp_reports', {
      serverSelectionTimeoutMS: 10000,
    });
    console.log('MongoDB connected successfully');
    // Seed default users (errors are non-fatal)
    const { seedUsers } = require('./routes/auth');
    try { await seedUsers(); } catch (e) { console.error('Seed warning:', e.message); }
  })().catch((err) => {
    // Don't cache a failed connection forever: the next request retries.
    dbReady = null;
    console.error('MongoDB connection failed:', err.name, err.message);
    throw err;
  });
  return dbReady;
};

// Middleware: wait for DB + seeding to finish before handling any request
app.use(async (req, res, next) => {
  try { await connectDB(); next(); }
  catch (err) { res.status(503).json({ success: false, message: 'Database unavailable' }); }
});

// Routes
const { router: authRouter } = require('./routes/auth');
app.use('/api/auth', authRouter);
app.use('/api/reports', require('./routes/reports'));

// Health check that actually touches the database. Also used by the daily
// Vercel cron (see vercel.json) so the free MongoDB Atlas cluster always sees
// activity and is never auto-paused for inactivity.
const dbHealth = async (req, res) => {
  try {
    await mongoose.connection.db.admin().ping();
    res.json({ status: 'ok', db: 'connected', message: 'BVP Report API is running' });
  } catch (err) {
    res.status(503).json({ status: 'error', db: 'unreachable' });
  }
};
app.get('/api/health', dbHealth);
app.get('/api/keepalive', dbHealth);

const PORT = process.env.PORT || 5000;
if (!process.env.VERCEL) {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
}

module.exports = app;
