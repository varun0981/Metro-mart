require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const amqp = require('amqplib');
const { Pool } = require('pg');

const PORT = Number(process.env.PORT || 3004);
const DATABASE_URL = process.env.DATABASE_URL;
const RABBITMQ_URL = process.env.RABBITMQ_URL;
const RABBITMQ_EXCHANGE = process.env.RABBITMQ_EXCHANGE || 'metromart.events';
const JWT_SECRET = process.env.JWT_SECRET;
const CATALOG_SERVICE_URL = process.env.CATALOG_SERVICE_URL;
const CART_SERVICE_URL = process.env.CART_SERVICE_URL;
const PAYMENT_SERVICE_URL = process.env.PAYMENT_SERVICE_URL;
const TAX_RATE = Number(process.env.TAX_RATE || 0.0825);
const DELIVERY_FEE = Number(process.env.DELIVERY_FEE || 5.99);
const FREE_DELIVERY_THRESHOLD = Number(process.env.FREE_DELIVERY_THRESHOLD || 35.0);

if (!DATABASE_URL) throw new Error('DATABASE_URL environment variable is required for order-service');
if (!RABBITMQ_URL) throw new Error('RABBITMQ_URL environment variable is required for order-service');
if (!JWT_SECRET) throw new Error('JWT_SECRET environment variable is required for order-service');
if (!CATALOG_SERVICE_URL) throw new Error('CATALOG_SERVICE_URL environment variable is required for order-service');
if (!CART_SERVICE_URL) throw new Error('CART_SERVICE_URL environment variable is required for order-service');
if (!PAYMENT_SERVICE_URL) throw new Error('PAYMENT_SERVICE_URL environment variable is required for order-service');

const ORDER_STATUSES = ['Pending', 'Packed', 'Out for Delivery', 'Delivered'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

const pool = new Pool({
  connectionString: DATABASE_URL,
  max: 12,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error(JSON.stringify({ level: 'error', service: 'order-service', message: 'PG pool error', error: err.message }));
});

let amqpConnection = null;
let amqpChannel = null;
let rabbitReady = false;

async function connectRabbitMQ() {
  try {
    amqpConnection = await amqp.connect(RABBITMQ_URL);
    amqpConnection.on('error', (err) => {
      rabbitReady = false;
      console.error(JSON.stringify({ level: 'warn', service: 'order-service', message: 'RabbitMQ error', error: err.message }));
    });
    amqpConnection.on('close', () => {
      rabbitReady = false;
      setTimeout(connectRabbitMQ, 5000).unref();
    });
    amqpChannel = await amqpConnection.createChannel();
    await amqpChannel.assertExchange(RABBITMQ_EXCHANGE, 'topic', { durable: true });
    await amqpChannel.assertQueue('order.created', { durable: true });
    await amqpChannel.bindQueue('order.created', RABBITMQ_EXCHANGE, 'order.created');
    rabbitReady = true;
    console.log(JSON.stringify({ level: 'info', service: 'order-service', message: 'Connected to RabbitMQ' }));
  } catch (err) {
    rabbitReady = false;
    console.error(JSON.stringify({ level: 'warn', service: 'order-service', message: 'RabbitMQ connect failed, retrying in 5s', error: err.message }));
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
    console.error(JSON.stringify({ level: 'warn', service: 'order-service', message: 'Publish failed', routingKey, error: err.message }));
    return false;
  }
}

async function initDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);
    await client.query(`
      CREATE TABLE IF NOT EXISTS orders (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_number VARCHAR(32) UNIQUE NOT NULL,
        user_id UUID NOT NULL,
        user_email VARCHAR(255) NOT NULL,
        user_name VARCHAR(120),
        status VARCHAR(30) NOT NULL DEFAULT 'Pending',
        payment_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',
        payment_method VARCHAR(40) NOT NULL,
        payment_id UUID,
        receipt_number VARCHAR(40),
        payment_display VARCHAR(80),
        delivery_address JSONB NOT NULL,
        delivery_window VARCHAR(80) NOT NULL DEFAULT 'Today, 2:00 PM - 4:00 PM',
        subtotal NUMERIC(10, 2) NOT NULL,
        delivery_fee NUMERIC(10, 2) NOT NULL,
        tax NUMERIC(10, 2) NOT NULL,
        total NUMERIC(10, 2) NOT NULL,
        status_history JSONB NOT NULL DEFAULT '[]',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS order_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        order_id UUID NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
        product_id UUID NOT NULL,
        product_slug VARCHAR(120),
        product_name VARCHAR(160) NOT NULL,
        brand VARCHAR(100),
        unit VARCHAR(40),
        image_url TEXT,
        unit_price NUMERIC(10, 2) NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        line_total NUMERIC(10, 2) NOT NULL
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);`);
  } finally {
    client.release();
  }
}

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `MM-${datePart}-${rand}`;
}

function formatOrder(row, items = []) {
  return {
    id: row.id,
    orderNumber: row.order_number,
    userId: row.user_id,
    userEmail: row.user_email,
    userName: row.user_name,
    status: row.status,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method,
    paymentId: row.payment_id,
    receiptNumber: row.receipt_number,
    paymentDisplay: row.payment_display,
    deliveryAddress: row.delivery_address,
    deliveryWindow: row.delivery_window,
    subtotal: Number(row.subtotal),
    deliveryFee: Number(row.delivery_fee),
    tax: Number(row.tax),
    total: Number(row.total),
    statusHistory: row.status_history || [],
    items: items.map((i) => ({
      id: i.id,
      productId: i.product_id,
      slug: i.product_slug,
      name: i.product_name,
      brand: i.brand,
      unit: i.unit,
      imageUrl: i.image_url,
      unitPrice: Number(i.unit_price),
      quantity: Number(i.quantity),
      lineTotal: Number(i.line_total),
    })),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (!token) return res.status(401).json({ error: 'Authentication required' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = { id: payload.sub, email: payload.email, name: payload.name, role: payload.role };
    req.rawToken = token;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

async function fetchJsonWithTimeout(url, options = {}, timeoutMs = 5000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } finally {
    clearTimeout(timer);
  }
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
      service: 'order-service',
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
  res.json({ status: 'ok', service: 'order-service', uptime: Math.round(process.uptime()) });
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
    service: 'order-service',
    checks,
  });
});

// Create order (Checkout flow)
app.post('/api/orders', requireAuth, async (req, res, next) => {
  try {
    const deliveryAddress = req.body.deliveryAddress || {};
    const street = String(deliveryAddress.street || '').trim();
    const city = String(deliveryAddress.city || '').trim();
    const state = String(deliveryAddress.state || '').trim().toUpperCase();
    const zipCode = String(deliveryAddress.zipCode || '').trim();
    const recipientName = String(deliveryAddress.recipientName || req.user.name || '').trim();

    if (!street || !city || !state || !zipCode) {
      return res.status(400).json({ error: 'Complete delivery address (street, city, state, ZIP) is required' });
    }

    const paymentMethod = String(req.body.paymentMethod || 'card').trim().toLowerCase();
    if (!['card', 'apple_pay', 'cod'].includes(paymentMethod)) {
      return res.status(400).json({ error: 'Invalid payment method' });
    }
    const deliveryWindow = String(req.body.deliveryWindow || 'Today, 2:00 PM - 4:00 PM').trim();

    // Load items either from request body or from cart-service
    let requestedItems = Array.isArray(req.body.items) ? req.body.items : null;
    if (!requestedItems || requestedItems.length === 0) {
      const cartRes = await fetchJsonWithTimeout(`${CART_SERVICE_URL}/api/cart`, {
        headers: { Authorization: `Bearer ${req.rawToken}` },
      });
      if (!cartRes.ok || !Array.isArray(cartRes.data.items) || cartRes.data.items.length === 0) {
        return res.status(400).json({ error: 'Your cart is empty' });
      }
      requestedItems = cartRes.data.items.map((i) => ({ productId: i.productId, quantity: i.quantity }));
    }

    // Fetch authoritative prices & stock from catalog-service
    const productIds = [...new Set(requestedItems.map((i) => String(i.productId)))];
    const catalogRes = await fetchJsonWithTimeout(`${CATALOG_SERVICE_URL}/api/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: productIds }),
    });
    if (!catalogRes.ok) {
      return res.status(502).json({ error: 'Unable to validate products with catalog service' });
    }

    const productMap = new Map((catalogRes.data.products || []).map((p) => [p.id, p]));
    const validatedItems = [];
    let subtotal = 0;

    for (const reqItem of requestedItems) {
      const qty = Math.max(1, parseInt(reqItem.quantity, 10) || 1);
      const product = productMap.get(reqItem.productId);
      if (!product) {
        return res.status(400).json({ error: `Product not found: ${reqItem.productId}` });
      }
      if (product.stock < qty) {
        return res.status(409).json({ error: `Insufficient stock for ${product.name} (${product.stock} left)` });
      }
      const lineTotal = round2(Number(product.price) * qty);
      subtotal += lineTotal;
      validatedItems.push({
        productId: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        unit: product.unit,
        imageUrl: product.imageUrl,
        unitPrice: Number(product.price),
        quantity: qty,
        lineTotal,
      });
    }

    subtotal = round2(subtotal);
    const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
    const tax = round2(subtotal * TAX_RATE);
    const total = round2(subtotal + deliveryFee + tax);

    const orderId = crypto.randomUUID();
    const orderNumber = generateOrderNumber();
    const idempotencyKey = String(req.headers['idempotency-key'] || `order-${orderId}`);

    // Charge payment via payment-service
    const paymentRes = await fetchJsonWithTimeout(`${PAYMENT_SERVICE_URL}/api/payments/process`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${req.rawToken}`,
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        orderId,
        userId: req.user.id,
        userEmail: req.user.email,
        amount: total,
        method: paymentMethod,
        cardNumber: req.body.cardNumber || '',
      }),
    }, 8000);

    if (!paymentRes.ok) {
      return res.status(paymentRes.status === 402 ? 402 : 502).json({
        error: paymentRes.data.error || 'Payment processing failed',
      });
    }

    const payment = paymentRes.data.payment;
    const nowIso = new Date().toISOString();
    const normalizedAddress = {
      label: deliveryAddress.label || 'Delivery',
      recipientName,
      street,
      aptSuite: String(deliveryAddress.aptSuite || '').trim(),
      city,
      state,
      zipCode,
      deliveryInstructions: String(deliveryAddress.deliveryInstructions || '').trim(),
    };
    const statusHistory = [
      { status: 'Pending', timestamp: nowIso, note: 'Order confirmed and sent to store' },
    ];

    // Save order + items in a transaction
    const client = await pool.connect();
    let orderRow;
    let itemRows = [];
    try {
      await client.query('BEGIN');
      const orderInsert = await client.query(
        `INSERT INTO orders (
           id, order_number, user_id, user_email, user_name, status,
           payment_status, payment_method, payment_id, receipt_number, payment_display,
           delivery_address, delivery_window, subtotal, delivery_fee, tax, total, status_history
         )
         VALUES ($1,$2,$3,$4,$5,'Pending',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         RETURNING *`,
        [
          orderId,
          orderNumber,
          req.user.id,
          req.user.email,
          req.user.name || recipientName,
          payment.status,
          payment.method,
          payment.id,
          payment.receiptNumber,
          payment.receipt?.displayMethod || payment.method,
          JSON.stringify(normalizedAddress),
          deliveryWindow,
          subtotal,
          deliveryFee,
          tax,
          total,
          JSON.stringify(statusHistory),
        ]
      );
      orderRow = orderInsert.rows[0];

      for (const item of validatedItems) {
        const iRes = await client.query(
          `INSERT INTO order_items (
             order_id, product_id, product_slug, product_name, brand, unit,
             image_url, unit_price, quantity, line_total
           )
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
           RETURNING *`,
          [orderId, item.productId, item.slug, item.name, item.brand, item.unit, item.imageUrl, item.unitPrice, item.quantity, item.lineTotal]
        );
        itemRows.push(iRes.rows[0]);
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }

    // Best-effort stock decrement (non-blocking if catalog is briefly slow)
    await Promise.allSettled(
      validatedItems.map((item) =>
        fetchJsonWithTimeout(`${CATALOG_SERVICE_URL}/api/products/${item.productId}/stock`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ delta: -item.quantity }),
        })
      )
    );

    // Clear user's cart in Redis via cart-service
    await fetchJsonWithTimeout(`${CART_SERVICE_URL}/api/cart`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${req.rawToken}` },
    }).catch(() => {});

    const order = formatOrder(orderRow, itemRows);

    // Publish order.created event to RabbitMQ
    await publishEvent('order.created', {
      eventType: 'order.created',
      eventId: crypto.randomUUID(),
      occurredAt: nowIso,
      orderId: order.id,
      orderNumber: order.orderNumber,
      userId: order.userId,
      userEmail: order.userEmail,
      userName: order.userName,
      total: order.total,
      itemCount: validatedItems.reduce((sum, i) => sum + i.quantity, 0),
      deliveryWindow: order.deliveryWindow,
      deliveryAddress: order.deliveryAddress,
      status: order.status,
      receiptNumber: order.receiptNumber,
    });

    return res.status(201).json({ order, payment });
  } catch (err) {
    return next(err);
  }
});

// List order history for authenticated user
app.get('/api/orders', requireAuth, async (req, res, next) => {
  try {
    const ordersRes = await pool.query(
      'SELECT * FROM orders WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50',
      [req.user.id]
    );
    if (ordersRes.rowCount === 0) {
      return res.json({ orders: [] });
    }
    const orderIds = ordersRes.rows.map((o) => o.id);
    const itemsRes = await pool.query(
      'SELECT * FROM order_items WHERE order_id = ANY($1::uuid[]) ORDER BY id ASC',
      [orderIds]
    );
    const itemsByOrder = new Map();
    for (const item of itemsRes.rows) {
      if (!itemsByOrder.has(item.order_id)) itemsByOrder.set(item.order_id, []);
      itemsByOrder.get(item.order_id).push(item);
    }

    const orders = ordersRes.rows.map((o) => formatOrder(o, itemsByOrder.get(o.id) || []));
    return res.json({ orders });
  } catch (err) {
    return next(err);
  }
});

// Get single order detail
app.get('/api/orders/:id', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return res.status(400).json({ error: 'Invalid order ID' });

    const orderRes = await pool.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    if (orderRes.rowCount === 0) return res.status(404).json({ error: 'Order not found' });

    const itemsRes = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [id]);
    return res.json({ order: formatOrder(orderRes.rows[0], itemsRes.rows) });
  } catch (err) {
    return next(err);
  }
});

// Update / advance order status (Pending -> Packed -> Out for Delivery -> Delivered)
app.patch('/api/orders/:id/status', requireAuth, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) return res.status(400).json({ error: 'Invalid order ID' });

    const existing = await pool.query('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    if (existing.rowCount === 0) return res.status(404).json({ error: 'Order not found' });

    const cur = existing.rows[0];
    const requestedStatus = req.body.status;
    let nextStatus;

    if (requestedStatus) {
      if (!ORDER_STATUSES.includes(requestedStatus)) {
        return res.status(400).json({ error: `Status must be one of: ${ORDER_STATUSES.join(', ')}` });
      }
      nextStatus = requestedStatus;
    } else {
      const idx = ORDER_STATUSES.indexOf(cur.status);
      nextStatus = ORDER_STATUSES[Math.min(idx + 1, ORDER_STATUSES.length - 1)];
    }

    if (nextStatus === cur.status) {
      const itemsRes = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [id]);
      return res.json({ order: formatOrder(cur, itemsRes.rows) });
    }

    const noteMap = {
      Pending: 'Order confirmed and sent to store',
      Packed: 'Fresh items picked and packed with cold packs',
      'Out for Delivery': 'Courier is on the way with your groceries',
      Delivered: 'Delivered safely to your doorstep',
    };

    const history = Array.isArray(cur.status_history) ? [...cur.status_history] : [];
    const nowIso = new Date().toISOString();
    history.push({ status: nextStatus, timestamp: nowIso, note: noteMap[nextStatus] || '' });

    const updated = await pool.query(
      `UPDATE orders
       SET status = $1, status_history = $2, updated_at = NOW()
       WHERE id = $3 AND user_id = $4
       RETURNING *`,
      [nextStatus, JSON.stringify(history), id, req.user.id]
    );
    const itemsRes = await pool.query('SELECT * FROM order_items WHERE order_id = $1', [id]);
    const order = formatOrder(updated.rows[0], itemsRes.rows);

    await publishEvent('order.created', {
      eventType: 'order.status_updated',
      eventId: crypto.randomUUID(),
      occurredAt: nowIso,
      orderId: order.id,
      orderNumber: order.orderNumber,
      userId: order.userId,
      userEmail: order.userEmail,
      userName: order.userName,
      total: order.total,
      status: nextStatus,
      note: noteMap[nextStatus],
    });

    return res.json({ order });
  } catch (err) {
    return next(err);
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  console.error(JSON.stringify({ level: 'error', service: 'order-service', message: err.message }));
  res.status(500).json({ error: 'Internal server error' });
});

let server;

async function start() {
  try {
    await initDatabase();
    await connectRabbitMQ();
    server = app.listen(PORT, '0.0.0.0', () => {
      console.log(JSON.stringify({ level: 'info', service: 'order-service', message: `Listening on port ${PORT}` }));
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', service: 'order-service', message: 'Failed to start', error: err.message }));
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', service: 'order-service', message: `Received ${signal}, shutting down gracefully` }));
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
