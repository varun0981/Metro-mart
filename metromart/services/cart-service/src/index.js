require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const jwt = require('jsonwebtoken');
const { createClient } = require('redis');

const PORT = Number(process.env.PORT || 3003);
const REDIS_URL = process.env.REDIS_URL;
const JWT_SECRET = process.env.JWT_SECRET;
const CATALOG_SERVICE_URL = process.env.CATALOG_SERVICE_URL;
const CART_TTL_SECONDS = Number(process.env.CART_TTL_SECONDS || 60 * 60 * 24 * 7);
const TAX_RATE = Number(process.env.TAX_RATE || 0.0825);
const DELIVERY_FEE = Number(process.env.DELIVERY_FEE || 5.99);
const FREE_DELIVERY_THRESHOLD = Number(process.env.FREE_DELIVERY_THRESHOLD || 35.0);

if (!REDIS_URL) {
  throw new Error('REDIS_URL environment variable is required for cart-service');
}
if (!JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required for cart-service');
}
if (!CATALOG_SERVICE_URL) {
  throw new Error('CATALOG_SERVICE_URL environment variable is required for cart-service');
}

const redisClient = createClient({
  url: REDIS_URL,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 200, 3000),
  },
});

redisClient.on('error', (err) => {
  console.error(JSON.stringify({ level: 'warn', service: 'cart-service', message: 'Redis error', error: err.message }));
});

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
      service: 'cart-service',
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    }));
  });
  next();
});

const SESSION_ID_RE = /^[a-zA-Z0-9_-]{8,128}$/;

function round2(val) {
  return Math.round((Number(val) + Number.EPSILON) * 100) / 100;
}

// Identify user (via verified JWT) or guest session (via X-Session-Id header)
function resolveCartOwner(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      req.user = { id: payload.sub, email: payload.email };
      req.cartKey = `cart:user:${payload.sub}`;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired token' });
    }
  }

  const sessionId = String(req.headers['x-session-id'] || '').trim();
  if (!sessionId || !SESSION_ID_RE.test(sessionId)) {
    return res.status(400).json({ error: 'Either a valid Bearer token or X-Session-Id header (8-128 chars) is required' });
  }
  req.sessionId = sessionId;
  req.cartKey = `cart:guest:${sessionId}`;
  return next();
}

async function fetchProductsBatch(productIds) {
  if (!productIds.length) return new Map();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${CATALOG_SERVICE_URL}/api/products/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: productIds }),
      signal: controller.signal,
    });
    if (!response.ok) return new Map();
    const data = await response.json();
    const map = new Map();
    for (const p of data.products || []) {
      map.set(p.id, p);
    }
    return map;
  } catch {
    return new Map();
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSingleProduct(productId) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4000);
  try {
    const response = await fetch(`${CATALOG_SERVICE_URL}/api/products/${encodeURIComponent(productId)}`, {
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data.product || null;
  } finally {
    clearTimeout(timeout);
  }
}

async function readCartMap(cartKey) {
  const raw = await redisClient.hGetAll(cartKey);
  const items = [];
  for (const [productId, json] of Object.entries(raw || {})) {
    try {
      const parsed = JSON.parse(json);
      if (parsed && parsed.quantity > 0) {
        items.push({ ...parsed, productId });
      }
    } catch {
      // Skip malformed entry
    }
  }
  return items;
}

async function buildCartResponse(cartKey) {
  const storedItems = await readCartMap(cartKey);
  if (storedItems.length === 0) {
    return {
      items: [],
      itemCount: 0,
      subtotal: 0,
      deliveryFee: 0,
      freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD,
      freeDeliveryRemaining: FREE_DELIVERY_THRESHOLD,
      taxRate: TAX_RATE,
      tax: 0,
      total: 0,
    };
  }

  const productMap = await fetchProductsBatch(storedItems.map((i) => i.productId));
  const items = [];
  let subtotal = 0;
  let itemCount = 0;

  for (const entry of storedItems) {
    const live = productMap.get(entry.productId);
    const price = live ? Number(live.price) : Number(entry.price || 0);
    const quantity = Number(entry.quantity);
    const lineTotal = round2(price * quantity);

    subtotal += lineTotal;
    itemCount += quantity;

    items.push({
      productId: entry.productId,
      slug: live ? live.slug : entry.slug,
      name: live ? live.name : entry.name,
      brand: live ? live.brand : entry.brand,
      categoryName: live ? live.categoryName : entry.categoryName,
      price,
      originalPrice: live ? live.originalPrice : entry.originalPrice || null,
      unit: live ? live.unit : entry.unit,
      stock: live ? live.stock : entry.stock ?? 99,
      imageUrl: live ? live.imageUrl : entry.imageUrl,
      quantity,
      lineTotal,
    });
  }

  subtotal = round2(subtotal);
  const deliveryFee = subtotal >= FREE_DELIVERY_THRESHOLD ? 0 : DELIVERY_FEE;
  const freeDeliveryRemaining = round2(Math.max(0, FREE_DELIVERY_THRESHOLD - subtotal));
  const tax = round2(subtotal * TAX_RATE);
  const total = round2(subtotal + deliveryFee + tax);

  return {
    items,
    itemCount,
    subtotal,
    deliveryFee,
    freeDeliveryThreshold: FREE_DELIVERY_THRESHOLD,
    freeDeliveryRemaining,
    taxRate: TAX_RATE,
    tax,
    total,
  };
}

// Health endpoints
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'cart-service', uptime: Math.round(process.uptime()) });
});

app.get('/health/ready', async (_req, res) => {
  try {
    const pong = redisClient.isReady ? await redisClient.ping() : null;
    if (pong === 'PONG') {
      return res.json({ status: 'ready', service: 'cart-service', checks: { redis: 'up' } });
    }
    return res.status(503).json({ status: 'not_ready', service: 'cart-service', checks: { redis: 'down' } });
  } catch (err) {
    return res.status(503).json({ status: 'not_ready', service: 'cart-service', checks: { redis: 'down' }, error: err.message });
  }
});

// Cart routes
app.get('/api/cart', resolveCartOwner, async (req, res, next) => {
  try {
    const cart = await buildCartResponse(req.cartKey);
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

app.post('/api/cart/items', resolveCartOwner, async (req, res, next) => {
  try {
    const productId = String(req.body.productId || '').trim();
    const quantity = Math.max(1, Math.min(99, parseInt(req.body.quantity, 10) || 1));

    if (!productId) {
      return res.status(400).json({ error: 'productId is required' });
    }

    const product = await fetchSingleProduct(productId);
    if (!product) {
      return res.status(404).json({ error: 'Product not found' });
    }
    if (!product.inStock || product.stock <= 0) {
      return res.status(409).json({ error: 'This item is currently out of stock' });
    }

    const existingRaw = await redisClient.hGet(req.cartKey, product.id);
    const existingQty = existingRaw ? Number(JSON.parse(existingRaw).quantity || 0) : 0;
    const nextQty = Math.min(product.stock, Math.min(99, existingQty + quantity));

    const snapshot = {
      productId: product.id,
      slug: product.slug,
      name: product.name,
      brand: product.brand,
      categoryName: product.categoryName,
      price: product.price,
      originalPrice: product.originalPrice,
      unit: product.unit,
      stock: product.stock,
      imageUrl: product.imageUrl,
      quantity: nextQty,
      updatedAt: new Date().toISOString(),
    };

    await redisClient.hSet(req.cartKey, product.id, JSON.stringify(snapshot));
    await redisClient.expire(req.cartKey, CART_TTL_SECONDS);

    const cart = await buildCartResponse(req.cartKey);
    return res.status(200).json(cart);
  } catch (err) {
    return next(err);
  }
});

app.put('/api/cart/items/:productId', resolveCartOwner, async (req, res, next) => {
  try {
    const { productId } = req.params;
    const quantity = parseInt(req.body.quantity, 10);

    if (!Number.isFinite(quantity) || quantity < 0 || quantity > 99) {
      return res.status(400).json({ error: 'Quantity must be an integer between 0 and 99' });
    }

    if (quantity === 0) {
      await redisClient.hDel(req.cartKey, productId);
      const cart = await buildCartResponse(req.cartKey);
      return res.json(cart);
    }

    const existingRaw = await redisClient.hGet(req.cartKey, productId);
    if (!existingRaw) {
      return res.status(404).json({ error: 'Item not found in cart' });
    }

    const product = await fetchSingleProduct(productId);
    const maxStock = product ? product.stock : 99;
    const finalQty = Math.min(quantity, maxStock);
    if (finalQty <= 0) {
      await redisClient.hDel(req.cartKey, productId);
    } else {
      const existing = JSON.parse(existingRaw);
      const updated = {
        ...existing,
        price: product ? product.price : existing.price,
        stock: maxStock,
        quantity: finalQty,
        updatedAt: new Date().toISOString(),
      };
      await redisClient.hSet(req.cartKey, productId, JSON.stringify(updated));
      await redisClient.expire(req.cartKey, CART_TTL_SECONDS);
    }

    const cart = await buildCartResponse(req.cartKey);
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

app.delete('/api/cart/items/:productId', resolveCartOwner, async (req, res, next) => {
  try {
    await redisClient.hDel(req.cartKey, req.params.productId);
    const cart = await buildCartResponse(req.cartKey);
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

app.delete('/api/cart', resolveCartOwner, async (req, res, next) => {
  try {
    await redisClient.del(req.cartKey);
    const cart = await buildCartResponse(req.cartKey);
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

// Merge guest session cart into authenticated user cart
app.post('/api/cart/merge', resolveCartOwner, async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required to merge carts' });
    }
    const guestSessionId = String(req.body.sessionId || '').trim();
    if (!guestSessionId || !SESSION_ID_RE.test(guestSessionId)) {
      const cart = await buildCartResponse(req.cartKey);
      return res.json(cart);
    }

    const guestKey = `cart:guest:${guestSessionId}`;
    const guestItems = await readCartMap(guestKey);
    if (guestItems.length > 0) {
      for (const item of guestItems) {
        const existingRaw = await redisClient.hGet(req.cartKey, item.productId);
        const existingQty = existingRaw ? Number(JSON.parse(existingRaw).quantity || 0) : 0;
        const merged = {
          ...item,
          quantity: Math.min(99, existingQty + Number(item.quantity || 1)),
          updatedAt: new Date().toISOString(),
        };
        await redisClient.hSet(req.cartKey, item.productId, JSON.stringify(merged));
      }
      await redisClient.expire(req.cartKey, CART_TTL_SECONDS);
      await redisClient.del(guestKey);
    }

    const cart = await buildCartResponse(req.cartKey);
    return res.json(cart);
  } catch (err) {
    return next(err);
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  console.error(JSON.stringify({ level: 'error', service: 'cart-service', message: err.message }));
  res.status(500).json({ error: 'Internal server error' });
});

let server;

async function start() {
  try {
    await redisClient.connect();
    server = app.listen(PORT, '0.0.0.0', () => {
      console.log(JSON.stringify({ level: 'info', service: 'cart-service', message: `Listening on port ${PORT}` }));
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', service: 'cart-service', message: 'Failed to start', error: err.message }));
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', service: 'cart-service', message: `Received ${signal}, shutting down gracefully` }));
  const cleanup = async () => {
    await redisClient.quit().catch(() => {});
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
