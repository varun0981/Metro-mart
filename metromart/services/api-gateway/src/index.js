require('dotenv').config();
const crypto = require('crypto');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const jwt = require('jsonwebtoken');
const { createProxyMiddleware } = require('http-proxy-middleware');

const PORT = Number(process.env.PORT || 8000);
const JWT_SECRET = process.env.JWT_SECRET;
const CORS_ORIGINS = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
const RATE_LIMIT_WINDOW_MS = Number(process.env.RATE_LIMIT_WINDOW_MS || 60000);
const RATE_LIMIT_MAX_REQUESTS = Number(process.env.RATE_LIMIT_MAX_REQUESTS || 300);

const SERVICES = {
  auth: process.env.AUTH_SERVICE_URL,
  catalog: process.env.CATALOG_SERVICE_URL,
  cart: process.env.CART_SERVICE_URL,
  order: process.env.ORDER_SERVICE_URL,
  payment: process.env.PAYMENT_SERVICE_URL,
  notification: process.env.NOTIFICATION_WORKER_URL,
};

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET environment variable is required for api-gateway');
}
for (const [name, url] of Object.entries(SERVICES)) {
  if (!url) {
    throw new Error(`Missing upstream service URL environment variable for: ${name}`);
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// CORS
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || CORS_ORIGINS.length === 0 || CORS_ORIGINS.includes('*') || CORS_ORIGINS.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error(`Origin ${origin} not allowed by CORS`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Session-Id', 'Idempotency-Key', 'X-Request-Id'],
  exposedHeaders: ['X-Cache', 'X-Request-Id'],
}));

// Request ID & structured logging
app.use((req, res, next) => {
  const reqId = req.headers['x-request-id'] || crypto.randomUUID();
  req.id = reqId;
  res.setHeader('X-Request-Id', reqId);
  next();
});

morgan.token('req-id', (req) => req.id);
app.use(morgan('{"level":"info","service":"api-gateway","reqId":":req-id","method":":method","url":":url","status":":status","durationMs":":response-time"}', {
  skip: (req) => req.path === '/health' || req.path === '/health/ready',
}));

// Global rate limiter for API routes
const apiLimiter = rateLimit({
  windowMs: RATE_LIMIT_WINDOW_MS,
  max: RATE_LIMIT_MAX_REQUESTS,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please slow down and try again shortly.' },
});

app.use('/api', apiLimiter);

// Strip untrusted client x-user-* headers and extract/forward verified JWT claims
app.use((req, _res, next) => {
  delete req.headers['x-user-id'];
  delete req.headers['x-user-email'];
  delete req.headers['x-user-name'];
  delete req.headers['x-user-role'];

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
  if (token) {
    try {
      const payload = jwt.verify(token, JWT_SECRET);
      req.verifiedUser = {
        id: String(payload.sub || ''),
        email: String(payload.email || ''),
        name: String(payload.name || ''),
        role: String(payload.role || 'customer'),
      };
    } catch {
      req.verifiedUser = null;
    }
  }
  next();
});

// Gateway Health & Readiness
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'api-gateway', uptime: Math.round(process.uptime()) });
});

app.get('/health/ready', async (_req, res) => {
  const checks = {};
  let allHealthy = true;

  await Promise.all(
    Object.entries(SERVICES).map(async ([name, baseUrl]) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3000);
      try {
        const resp = await fetch(`${baseUrl}/health`, { signal: controller.signal });
        checks[name] = resp.ok ? 'up' : `error_${resp.status}`;
        if (!resp.ok) allHealthy = false;
      } catch {
        checks[name] = 'down';
        allHealthy = false;
      } finally {
        clearTimeout(timer);
      }
    })
  );

  return res.status(allHealthy ? 200 : 503).json({
    status: allHealthy ? 'ready' : 'degraded',
    service: 'api-gateway',
    checks,
  });
});

// Helper to create hardened proxy middleware with JWT header forwarding
function buildProxy(name, target, pathFilter) {
  return createProxyMiddleware({
    target,
    changeOrigin: true,
    pathFilter,
    proxyTimeout: 15000,
    timeout: 15000,
    on: {
      proxyReq: (proxyReq, req) => {
        if (req.id) {
          proxyReq.setHeader('X-Request-Id', req.id);
        }
        if (req.verifiedUser) {
          proxyReq.setHeader('X-User-Id', req.verifiedUser.id);
          proxyReq.setHeader('X-User-Email', req.verifiedUser.email);
          proxyReq.setHeader('X-User-Name', req.verifiedUser.name);
          proxyReq.setHeader('X-User-Role', req.verifiedUser.role);
        }
      },
      error: (err, _req, res) => {
        console.error(JSON.stringify({
          level: 'error',
          service: 'api-gateway',
          upstream: name,
          message: err.message,
        }));
        if (res && !res.headersSent) {
          res.status(502).json({ error: `Service temporarily unavailable (${name})` });
        }
      },
    },
  });
}

// Route table (DO NOT attach express.json() before proxies!)
app.use(buildProxy('auth-service', SERVICES.auth, ['/api/auth']));
app.use(buildProxy('catalog-service', SERVICES.catalog, ['/api/products', '/api/categories']));
app.use(buildProxy('cart-service', SERVICES.cart, ['/api/cart']));
app.use(buildProxy('order-service', SERVICES.order, ['/api/orders']));
app.use(buildProxy('payment-service', SERVICES.payment, ['/api/payments']));
app.use(buildProxy('notification-worker', SERVICES.notification, ['/api/notifications']));

// Root info
app.get('/', (_req, res) => {
  res.json({
    service: 'MetroMart API Gateway',
    version: '1.0.0',
    routes: ['/api/auth', '/api/products', '/api/categories', '/api/cart', '/api/orders', '/api/payments', '/api/notifications'],
    health: ['/health', '/health/ready'],
  });
});

app.use((_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

app.use((err, _req, res, _next) => {
  console.error(JSON.stringify({ level: 'error', service: 'api-gateway', message: err.message }));
  res.status(500).json({ error: 'Gateway error' });
});

const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(JSON.stringify({ level: 'info', service: 'api-gateway', message: `Listening on port ${PORT}` }));
});

function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', service: 'api-gateway', message: `Received ${signal}, shutting down gracefully` }));
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
