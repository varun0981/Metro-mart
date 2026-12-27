require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { pool, redisClient, initDatabase, initRedis } = require('./db');

const PORT = Number(process.env.PORT || 3002);
const CACHE_TTL_SECONDS = Number(process.env.CACHE_TTL_SECONDS || 60);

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
      service: 'catalog-service',
      method: req.method,
      path: req.originalUrl,
      status: res.statusCode,
      durationMs: Date.now() - start,
    }));
  });
  next();
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function formatProduct(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    brand: row.brand,
    categoryId: row.category_id,
    categorySlug: row.category_slug,
    categoryName: row.category_name,
    price: Number(row.price),
    originalPrice: row.original_price !== null ? Number(row.original_price) : null,
    unit: row.unit,
    stock: Number(row.stock),
    inStock: Number(row.stock) > 0,
    badges: row.badges || [],
    rating: Number(row.rating),
    reviewCount: Number(row.review_count),
    popularity: Number(row.popularity),
    isOrganic: Boolean(row.is_organic),
    origin: row.origin || '',
    description: row.description || '',
    nutritionHighlights: row.nutrition_highlights || [],
    imageUrl: row.image_url,
    createdAt: row.created_at,
  };
}

async function getCache(key) {
  try {
    if (!redisClient.isReady) return null;
    const raw = await redisClient.get(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function setCache(key, value, ttl = CACHE_TTL_SECONDS) {
  try {
    if (!redisClient.isReady) return;
    await redisClient.set(key, JSON.stringify(value), { EX: ttl });
  } catch {
    // Non-fatal cache write error
  }
}

async function invalidateCatalogCache() {
  try {
    if (!redisClient.isReady) return;
    const keys = [];
    for await (const key of redisClient.scanIterator({ MATCH: 'catalog:*', COUNT: 100 })) {
      keys.push(key);
    }
    if (keys.length > 0) {
      await redisClient.del(keys);
    }
  } catch {
    // Non-fatal cache invalidation error
  }
}

// Health endpoints
app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'catalog-service', uptime: Math.round(process.uptime()) });
});

app.get('/health/ready', async (_req, res) => {
  const checks = { postgres: 'down', redis: 'down' };
  let healthy = true;
  try {
    await pool.query('SELECT 1');
    checks.postgres = 'up';
  } catch {
    healthy = false;
  }
  try {
    if (redisClient.isReady) {
      const pong = await redisClient.ping();
      checks.redis = pong === 'PONG' ? 'up' : 'down';
      if (checks.redis !== 'up') healthy = false;
    } else {
      healthy = false;
    }
  } catch {
    healthy = false;
  }

  return res.status(healthy ? 200 : 503).json({
    status: healthy ? 'ready' : 'not_ready',
    service: 'catalog-service',
    checks,
  });
});

// Categories
app.get('/api/categories', async (_req, res, next) => {
  try {
    const cacheKey = 'catalog:categories';
    const cached = await getCache(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json(cached);
    }

    const result = await pool.query(`
      SELECT c.id, c.slug, c.name, c.description, c.icon, c.sort_order,
             COUNT(p.id)::int AS product_count
      FROM categories c
      LEFT JOIN products p ON p.category_id = c.id
      GROUP BY c.id
      ORDER BY c.sort_order ASC, c.name ASC
    `);

    const payload = {
      categories: result.rows.map((r) => ({
        id: r.id,
        slug: r.slug,
        name: r.name,
        description: r.description,
        icon: r.icon,
        sortOrder: r.sort_order,
        productCount: r.product_count,
      })),
    };

    await setCache(cacheKey, payload);
    res.set('X-Cache', 'MISS');
    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

// Product listing with filters, search, sort & pagination
app.get('/api/products', async (req, res, next) => {
  try {
    const category = String(req.query.category || '').trim().toLowerCase();
    const search = String(req.query.search || '').trim();
    const sort = String(req.query.sort || 'popular').trim().toLowerCase();
    const organic = req.query.organic === 'true';
    const sale = req.query.sale === 'true';
    const inStock = req.query.inStock === 'true';
    const badge = String(req.query.badge || '').trim();
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 60));
    const offset = (page - 1) * limit;

    const cacheKey = `catalog:products:${JSON.stringify({ category, search, sort, organic, sale, inStock, badge, page, limit })}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json(cached);
    }

    const conditions = [];
    const params = [];

    if (category && category !== 'all') {
      params.push(category);
      conditions.push(`c.slug = $${params.length}`);
    }
    if (search) {
      params.push(`%${search}%`);
      const idx = params.length;
      conditions.push(`(p.name ILIKE $${idx} OR p.brand ILIKE $${idx} OR p.description ILIKE $${idx} OR c.name ILIKE $${idx})`);
    }
    if (organic) {
      conditions.push('p.is_organic = TRUE');
    }
    if (sale) {
      conditions.push('p.original_price IS NOT NULL AND p.original_price > p.price');
    }
    if (inStock) {
      conditions.push('p.stock > 0');
    }
    if (badge) {
      params.push(badge);
      conditions.push(`$${params.length} = ANY(p.badges)`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    let orderBy = 'p.popularity DESC, p.rating DESC, p.name ASC';
    switch (sort) {
      case 'price_asc':
        orderBy = 'p.price ASC, p.name ASC';
        break;
      case 'price_desc':
        orderBy = 'p.price DESC, p.name ASC';
        break;
      case 'rating':
        orderBy = 'p.rating DESC, p.review_count DESC';
        break;
      case 'name':
        orderBy = 'p.name ASC';
        break;
      default:
        orderBy = 'p.popularity DESC, p.rating DESC, p.name ASC';
    }

    const countResult = await pool.query(
      `SELECT COUNT(*)::int AS total
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}`,
      params
    );
    const total = countResult.rows[0].total;

    params.push(limit);
    const limitIdx = params.length;
    params.push(offset);
    const offsetIdx = params.length;

    const result = await pool.query(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       ${whereClause}
       ORDER BY ${orderBy}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      params
    );

    const payload = {
      products: result.rows.map(formatProduct),
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };

    await setCache(cacheKey, payload);
    res.set('X-Cache', 'MISS');
    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

// Batch product lookup (for cart-service & order-service)
app.post('/api/products/batch', async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body.ids) ? req.body.ids.filter((id) => UUID_RE.test(String(id))) : [];
    if (ids.length === 0) {
      return res.json({ products: [] });
    }
    const result = await pool.query(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE p.id = ANY($1::uuid[])`,
      [ids]
    );
    return res.json({ products: result.rows.map(formatProduct) });
  } catch (err) {
    return next(err);
  }
});

// Single product lookup by UUID or slug
app.get('/api/products/:idOrSlug', async (req, res, next) => {
  try {
    const { idOrSlug } = req.params;
    const cacheKey = `catalog:product:${idOrSlug}`;
    const cached = await getCache(cacheKey);
    if (cached) {
      res.set('X-Cache', 'HIT');
      return res.json(cached);
    }

    const isUuid = UUID_RE.test(idOrSlug);
    const result = await pool.query(
      `SELECT p.*, c.slug AS category_slug, c.name AS category_name
       FROM products p
       JOIN categories c ON c.id = p.category_id
       WHERE ${isUuid ? 'p.id = $1' : 'p.slug = $1'}`,
      [idOrSlug]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Product not found' });
    }

    const payload = { product: formatProduct(result.rows[0]) };
    await setCache(cacheKey, payload);
    res.set('X-Cache', 'MISS');
    return res.json(payload);
  } catch (err) {
    return next(err);
  }
});

// Stock update (called by order-service on checkout)
app.patch('/api/products/:id/stock', async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!UUID_RE.test(id)) {
      return res.status(400).json({ error: 'Invalid product ID' });
    }
    const delta = parseInt(req.body.delta, 10);
    if (!Number.isFinite(delta) || delta === 0) {
      return res.status(400).json({ error: 'Non-zero integer delta is required' });
    }

    const result = await pool.query(
      `UPDATE products
       SET stock = stock + $1, updated_at = NOW()
       WHERE id = $2 AND stock + $1 >= 0
       RETURNING id, slug, name, stock`,
      [delta, id]
    );

    if (result.rowCount === 0) {
      const check = await pool.query('SELECT id, stock FROM products WHERE id = $1', [id]);
      if (check.rowCount === 0) {
        return res.status(404).json({ error: 'Product not found' });
      }
      return res.status(409).json({ error: 'Insufficient stock', available: check.rows[0].stock });
    }

    await invalidateCatalogCache();
    return res.json({ product: result.rows[0] });
  } catch (err) {
    return next(err);
  }
});

app.use((_req, res) => {
  res.status(404).json({ error: 'Route not found' });
});

app.use((err, _req, res, _next) => {
  console.error(JSON.stringify({ level: 'error', service: 'catalog-service', message: err.message }));
  res.status(500).json({ error: 'Internal server error' });
});

let server;

async function start() {
  try {
    await initDatabase();
    await initRedis();
    server = app.listen(PORT, '0.0.0.0', () => {
      console.log(JSON.stringify({ level: 'info', service: 'catalog-service', message: `Listening on port ${PORT}` }));
    });
  } catch (err) {
    console.error(JSON.stringify({ level: 'error', service: 'catalog-service', message: 'Failed to start', error: err.message }));
    process.exit(1);
  }
}

async function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', service: 'catalog-service', message: `Received ${signal}, shutting down gracefully` }));
  const cleanup = async () => {
    await redisClient.quit().catch(() => {});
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
