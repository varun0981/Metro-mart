require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const amqp = require('amqplib');
const { Pool } = require('pg');

const PORT = Number(process.env.PORT || 3005);
const DATABASE_URL = process.env.DATABASE_URL;
const RABBITMQ_URL = process.env.RABBITMQ_URL;
const RABBITMQ_EXCHANGE = process.env.RABBITMQ_EXCHANGE || 'metromart.events';
const JWT_SECRET = process.env.JWT_SECRET;

if (!DATABASE_URL) throw new Error('DATABASE_URL environment variable is required for payment-service');
if (!RABBITMQ_URL) throw new Error('RABBITMQ_URL environment variable is required for payment-service');
if (!JWT_SECRET) throw new Error('JWT_SECRET environment variable is required for payment-service');

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error(JSON.stringify({ level: 'error', service: 'payment-service', message: 'PG pool error', error: err.message }));
});

let amqpConnection = null;
let amqpChannel = null;
let rabbitReady = false;

async function connectRabbitMQ() {
  try {
    amqpConnection = await amqp.connect(RABBITMQ_URL);
    amqpConnection.on('error', (err) => {
      rabbitReady = false;
      console.error(JSON.stringify({ level: 'warn', service: 'payment-service', message: 'RabbitMQ error', error: err.message }));
    });
    amqpConnection.on('close', () => {
      rabbitReady = false;
      setTimeout(connectRabbitMQ, 5000).unref();
    });
    amqpChannel = await amqpConnection.createChannel();
    await amqpChannel.assertExchange(RABBITMQ_EXCHANGE, 'topic', { durable: true });
    await amqpChannel.assertQueue('payment.completed', { durable: true });
    await amqpChannel.bindQueue('payment.completed', RABBITMQ_EXCHANGE, 'payment.completed');
    rabbitReady = true;
    console.log(JSON.stringify({ level: 'info', service: 'payment-service', message: 'Connected to RabbitMQ' }));
  } catch (err) {
    rabbitReady = false;
    console.error(JSON.stringify({ level: 'warn', service: 'payment-service', message: 'RabbitMQ connect failed, retrying in 5s', error: err.message }));
    setTimeout(connectRabbitMQ, 5000).unref();
  }
}

async function publishEvent(routingKey, payload) {
  if (!rabbitReady || !amqpChannel) return false;
  try {
    amqpChannel.publish(
      RABBITMQ_EXCHANGE,
      routingKey,
      Buffer.from(JSON.stringify(payload)),
      { persistent: true, contentType: 'application/json', timestamp: Date.now() }
    );
    return true;
  } catch (err) {
    console.error(JSON.stringify({ level: 'warn', service: 'payment-service', message: 'Failed to publish event', routingKey, error: err.message }));
    return false;
  }
}

async function initDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        idempotency_key VARCHAR(128) UNIQUE NOT NULL,
        order_id UUID NOT NULL,
        user_id UUID,
        user_email VARCHAR(255),
        amount NUMERIC(10, 2) NOT NULL CHECK (amount >= 0),
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        method VARCHAR(40) NOT NULL,
        card_last4 VARCHAR(4),
        card_brand VARCHAR(24),
        status VARCHAR(30) NOT NULL,
        receipt_number VARCHAR(40) UNIQUE NOT NULL,
        receipt_data JSONB NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_payments_order_id ON payments(order_id);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_payments_user_id ON payments(user_id);`);
  } finally {
    client.release();
  }
}

function generateReceiptNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `MM-RCP-${datePart}-${rand}`;
}

function formatPayment(row) {
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    orderId: row.order_id,
    userId: row.user_id,
    userEmail: row.user_email,
    amount: Number(row.amount),
    currency: row.currency,
    method: row.method,
    cardLast4: row.card_last4,
    cardBrand: row.card_brand,
    status: row.status,
    receiptNumber: row.receipt_number,
    receipt: row.receipt_data,
    createdAt: row.created_at,
  };
}

function optionalAuth(req, _res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      req.user = { id: payload.sub, email: payload.email };
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = { id: payload.sub, email: payload.email };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

const VALID_METHODS = new Set(['card', 'apple_pay', 'cod']);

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
      service: 'payment-service',
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    }));
  });
  next();
});

// Health endpoints
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'payment-service', uptime: Math.round(process.uptime()) });
});

app.get('/health/ready', async (_req, res) => {
  const checks = { postgres: 'down', rabbitmq: rabbitReady ? 'up' : 'down' };
  let healthy = rabbitReady;
  try {
    await pool.query('SELECT 1');
    checks.postgres = 'up';
  } catch {
    healthy = false;
  }
  return res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ready' : 'not_ready',
    service: 'payment-service',
    checks,
  });
});

// Process mock payment with idempotency key support
app.post('/api/payments/process', optionalAuth, async (req, res, next) => {
  try {
    const idempotencyKey = String(
      req.headers['idempotency-key'] || req.body.idempotencyKey || ''
    ).trim();

    if (!idempotencyKey || idempotencyKey.length < 4 || idempotencyKey.length > 128) {
      return res.status(400).json({ error: 'Valid Idempotency-Key header is required' });
    }

    // Return cached idempotent payment if already processed
    const existing = await pool.query(
      'SELECT * FROM payments WHERE idempotency_key = $1',
      [idempotencyKey]
    );
    if (existing.rowCount > 0) {
      return res.status(200).json({
        payment: formatPayment(existing.rows[0]),
        idempotentReplay: true,
      });
    }

    const orderId = String(req.body.orderId || '').trim();
    const userId = req.body.userId || (req.user ? req.user.id : null);
    const userEmail = req.body.userEmail || (req.user ? req.user.email : null);
    const amount = Number(req.body.amount);
    const method = String(req.body.method || 'card').trim().toLowerCase();
    const cardNumberRaw = String(req.body.cardNumber || '').replace(/\D/g, '');
    const cardBrand = method === 'card'
      ? (cardNumberRaw.startsWith('4') ? 'Visa' : cardNumberRaw.startsWith('5') ? 'Mastercard' : cardNumberRaw.startsWith('3') ? 'Amex' : 'Card')
      : method === 'apple_pay'
        ? 'Apple Pay'
        : 'Cash on Delivery';
    const cardLast4 = method === 'card'
      ? (cardNumberRaw.slice(-4) || '4242')
      : null;

    if (!orderId) {
      return res.status(400).json({ error: 'orderId is required' });
    }
    if (!Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ error: 'Valid non-negative amount is required' });
    }
    if (!VALID_METHODS.has(method)) {
      return res.status(400).json({ error: 'Payment method must be card, apple_pay, or cod' });
    }

    // Simulate payment status (card ending in 0002 simulates a declined card)
    const isDeclined = method === 'card' && cardNumberRaw.endsWith('0002');
    const status = isDeclined
      ? 'FAILED'
      : method === 'cod'
        ? 'PENDING_COD'
        : 'COMPLETED';

    const receiptNumber = generateReceiptNumber();
    const processedAt = new Date().toISOString();
    const receiptData = {
      receiptNumber,
      merchant: 'MetroMart Grocery Inc.',
      orderId,
      amount: Number(amount.toFixed(2)),
      currency: 'USD',
      method,
      displayMethod: cardLast4 ? `${cardBrand} •••• ${cardLast4}` : cardBrand,
      status,
      processedAt,
      authorizationCode: status === 'FAILED' ? null : crypto.randomBytes(3).toString('hex').toUpperCase(),
    };

    const insertRes = await pool.query(
      `INSERT INTO payments (
         idempotency_key, order_id, user_id, user_email, amount, currency,
         method, card_last4, card_brand, status, receipt_number, receipt_data
       )
       VALUES ($1,$2,$3,$4,$5,'USD',$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [idempotencyKey, orderId, userId, userEmail, amount.toFixed(2), method, cardLast4, cardBrand, status, receiptNumber, JSON.stringify(receiptData)]
    );

    const payment = formatPayment(insertRes.rows[0]);

    if (status === 'FAILED') {
      return res.status(402).json({
        error: 'Payment declined by issuer (simulated test card ending in 0002)',
        payment,
      });
    }

    await publishEvent('payment.completed', {
      eventType: 'payment.completed',
      eventId: crypto.randomUUID(),
      occurredAt: processedAt,
      paymentId: payment.id,
      orderId: payment.orderId,
      userId: payment.userId,
      userEmail: payment.userEmail,
      amount: payment.amount,
      currency: payment.currency,
      method: payment.method,
      displayMethod: receiptData.displayMethod,
      receiptNumber: payment.receiptNumber,
      status: payment.status,
    });

    return res.status(201).json({ payment, idempotentReplay: false });
  } catch (err) {
    if (err.code === '23505') {
      // Handle race condition on idempotency_key
      const key = String(req.headers['idempotency-key'] || req.body.idempotencyKey || '').trim();
      const replay = await pool.query('SELECT * FROM payments WHERE idempotency_key = $1', [key]);
      if (replay.rowCount > 0) {
        return res.status(200).json({ payment: formatPayment(replay.rows[0]), idempotentReplay: true });
      }
    }
    return next(err);
  }
});

// Get payment by order ID
app.get('/api/payments/order/:orderId', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT * FROM payments WHERE order_id = $1 AND user_id = $2 ORDER BY created_at DESC LIMIT 1',
      [req.params.orderId, req.user.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Payment receipt not found' });
    }
    return res.json({ payment: formatPayment(result.rows[0]) });
  } catch (err) {
    return next(err);
  }
});

// Get user payment receipts
app.get('/api/payments', requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      'SELECT * FROM payments WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.user.id]
    );
    return res.json({ payments: result.rows.map(formatPayment) });
  } catch (err) {
    return next(err);
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  console.error(JSON.stringify({ level: 'error', service: 'payment-service', message: err.message }));
  res.status(500).json({ error: 'Internal server error' });
});

let server;

async function start() {
  try {
    await initDatabase();
    await connectRabbitMQ();
    server = app.listen(PORT, '0.0.0.0', () => {
      console.log(JSON.stringify({ level: 'info', service: 'payment-service', message: `Listening on port ${PORT}` }));
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', service: 'payment-service', message: 'Failed to start', error: err.message }));
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', service: 'payment-service', message: `Received ${signal}, shutting down gracefully` }));
  const cleanup = async () => {
    await amqpChannel?.close().catch(() => {});
    await amqpConnection?.close().catch(() => {});
    await pool.end().catch(() => {});
    process.exit(0);
  };
  if (server) {
    server.close(cleanup);
    setTimeout(() => process.exit(1), 10000).unref();
  } else {
    await cleanup();
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start();
