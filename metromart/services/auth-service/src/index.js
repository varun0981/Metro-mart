require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { pool, initDatabase } = require('./db');

const PORT = Number(process.env.PORT || 3001);
const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required for auth-service');
}

const app = express();
app.disable('x-powered-by');
app.use(helmet());
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path === '/health' || req.path === '/health/ready') return;
    console.log(JSON.stringify({
      level: 'info',
      service: 'auth-service',
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    }));
  });
  next();
});

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sanitizeUser(row) {
  return {
    id: row.id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone || '',
    role: row.role,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function sanitizeAddress(row) {
  return {
    id: row.id,
    userId: row.user_id,
    label: row.label,
    recipientName: row.recipient_name,
    street: row.street,
    aptSuite: row.apt_suite || '',
    city: row.city,
    state: row.state,
    zipCode: row.zip_code,
    deliveryInstructions: row.delivery_instructions || '',
    isDefault: row.is_default,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function signToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.full_name,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role,
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

// Health endpoints
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'auth-service', uptime: Math.round(process.uptime()) });
});

app.get('/health/ready', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    return res.json({ status: 'ready', service: 'auth-service', checks: { postgres: 'up' } });
  } catch (err) {
    return res.status(503).json({ status: 'not_ready', service: 'auth-service', checks: { postgres: 'down' }, error: err.message });
  }
});

// Register
app.post('/api/auth/register', async (req, res, next) => {
  try {
    const fullName = String(req.body.fullName || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const phone = String(req.body.phone || '').trim();

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters' });
    }
    if (!EMAIL_RE.test(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const existing = await pool.query('SELECT id FROM users WHERE email = $1', [email]);
    if (existing.rowCount > 0) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO users (full_name, email, password_hash, phone, role)
       VALUES ($1, $2, $3, $4, 'customer')
       RETURNING id, full_name, email, phone, role, created_at, updated_at`,
      [fullName, email, passwordHash, phone || null]
    );

    const userRow = result.rows[0];
    const token = signToken(userRow);

    return res.status(201).json({
      token,
      user: sanitizeUser(userRow),
    });
  } catch (err) {
    return next(err);
  }
});

// Login
app.post('/api/auth/login', async (req, res, next) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!EMAIL_RE.test(email) || !password) {
      return res.status(400).json({ error: 'Valid email and password are required' });
    }

    const result = await pool.query(
      `SELECT id, full_name, email, password_hash, phone, role, created_at, updated_at
       FROM users WHERE email = $1`,
      [email]
    );

    if (result.rowCount === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const userRow = result.rows[0];
    const isMatch = await bcrypt.compare(password, userRow.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const token = signToken(userRow);
    return res.json({
      token,
      user: sanitizeUser(userRow),
    });
  } catch (err) {
    return next(err);
  }
});

// Current profile
app.get('/api/auth/me', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, email, phone, role, created_at, updated_at
       FROM users WHERE id = $1`,
      [req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }
    const addresses = await pool.query(
      `SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [req.user.id]
    );
    return res.json({
      user: sanitizeUser(result.rows[0]),
      addresses: addresses.rows.map(sanitizeAddress),
    });
  } catch (err) {
    return next(err);
  }
});

// Update profile
app.put('/api/auth/me', requireAuth, async (req, res, next) => {
  try {
    const fullName = String(req.body.fullName || '').trim();
    const phone = String(req.body.phone || '').trim();

    if (fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters' });
    }

    const result = await pool.query(
      `UPDATE users
       SET full_name = $1, phone = $2, updated_at = NOW()
       WHERE id = $3
       RETURNING id, full_name, email, phone, role, created_at, updated_at`,
      [fullName, phone || null, req.user.id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.json({ user: sanitizeUser(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// Saved delivery addresses
app.get('/api/auth/addresses', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      `SELECT * FROM addresses WHERE user_id = $1 ORDER BY is_default DESC, created_at DESC`,
      [req.user.id]
    );
    return res.json({ addresses: result.rows.map(sanitizeAddress) });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/auth/addresses', requireAuth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const label = String(req.body.label || 'Home').trim().slice(0, 40);
    const recipientName = String(req.body.recipientName || req.user.name || '').trim();
    const street = String(req.body.street || '').trim();
    const aptSuite = String(req.body.aptSuite || '').trim();
    const city = String(req.body.city || '').trim();
    const state = String(req.body.state || '').trim().toUpperCase();
    const zipCode = String(req.body.zipCode || '').trim();
    const deliveryInstructions = String(req.body.deliveryInstructions || '').trim();
    const isDefault = Boolean(req.body.isDefault);

    if (!recipientName || !street || !city || !state || !zipCode) {
      return res.status(400).json({ error: 'Recipient name, street, city, state, and ZIP code are required' });
    }

    await client.query('BEGIN');
    const countRes = await client.query('SELECT COUNT(*)::int AS cnt FROM addresses WHERE user_id = $1', [req.user.id]);
    const shouldBeDefault = isDefault || countRes.rows[0].cnt === 0;

    if (shouldBeDefault) {
      await client.query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1', [req.user.id]);
    }

    const result = await client.query(
      `INSERT INTO addresses (user_id, label, recipient_name, street, apt_suite, city, state, zip_code, delivery_instructions, is_default)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [req.user.id, label, recipientName, street, aptSuite || null, city, state, zipCode, deliveryInstructions || null, shouldBeDefault]
    );
    await client.query('COMMIT');

    return res.status(201).json({ address: sanitizeAddress(result.rows[0]) });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

app.put('/api/auth/addresses/:id', requireAuth, async (req, res, next) => {
  const client = await pool.connect();
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid address ID' });
    }

    await client.query('BEGIN');
    const existing = await client.query('SELECT * FROM addresses WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    if (existing.rowCount === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Address not found' });
    }

    const cur = existing.rows[0];
    const isDefault = req.body.isDefault !== undefined ? Boolean(req.body.isDefault) : cur.is_default;
    if (isDefault) {
      await client.query('UPDATE addresses SET is_default = FALSE WHERE user_id = $1', [req.user.id]);
    }

    const updated = await client.query(
      `UPDATE addresses
       SET label = $1,
           recipient_name = $2,
           street = $3,
           apt_suite = $4,
           city = $5,
           state = $6,
           zip_code = $7,
           delivery_instructions = $8,
           is_default = $9,
           updated_at = NOW()
       WHERE id = $10 AND user_id = $11
       RETURNING *`,
      [
        req.body.label !== undefined ? String(req.body.label).trim() : cur.label,
        req.body.recipientName !== undefined ? String(req.body.recipientName).trim() : cur.recipient_name,
        req.body.street !== undefined ? String(req.body.street).trim() : cur.street,
        req.body.aptSuite !== undefined ? String(req.body.aptSuite).trim() || null : cur.apt_suite,
        req.body.city !== undefined ? String(req.body.city).trim() : cur.city,
        req.body.state !== undefined ? String(req.body.state).trim().toUpperCase() : cur.state,
        req.body.zipCode !== undefined ? String(req.body.zipCode).trim() : cur.zip_code,
        req.body.deliveryInstructions !== undefined ? String(req.body.deliveryInstructions).trim() || null : cur.delivery_instructions,
        isDefault,
        id,
        req.user.id,
      ]
    );
    await client.query('COMMIT');

    return res.json({ address: sanitizeAddress(updated.rows[0]) });
  } catch (err) {
    await client.query('ROLLBACK');
    return next(err);
  } finally {
    client.release();
  }
});

app.delete('/api/auth/addresses/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid address ID' });
    }
    const deleted = await pool.query(
      'DELETE FROM addresses WHERE id = $1 AND user_id = $2 RETURNING id, is_default',
      [id, req.user.id]
    );
    if (deleted.rowCount === 0) {
      return res.status(404).json({ error: 'Address not found' });
    }
    if (deleted.rows[0].is_default) {
      await pool.query(
        `UPDATE addresses SET is_default = TRUE
         WHERE id = (SELECT id FROM addresses WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1)`,
        [req.user.id]
      );
    }
    return res.json({ deleted: true, id });
  } catch (err) {
    return next(err);
  }
});

// 404 & Error handler
app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  console.error(JSON.stringify({ level: 'error', service: 'auth-service', message: err.message }));
  res.status(500).json({ error: 'Internal server error' });
});

let server;

async function start() {
  try {
    await initDatabase();
    server = app.listen(PORT, '0.0.0.0', () => {
      console.log(JSON.stringify({ level: 'info', service: 'auth-service', message: `Listening on port ${PORT}` }));
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', service: 'auth-service', message: 'Failed to start', error: err.message }));
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', service: 'auth-service', message: `Received ${signal}, shutting down gracefully` }));
  if (server) {
    server.close(async () => {
      await pool.end().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
  } else {
    await pool.end().catch(() => {});
    process.exit(0);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
