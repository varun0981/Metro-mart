const { Pool } = require('pg');
const { createClient } = require('redis');
const { CATEGORIES, PRODUCTS } = require('./seed');

const databaseUrl = process.env.DATABASE_URL;
const redisUrl = process.env.REDIS_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is required for catalog-service');
}
if (!redisUrl) {
  throw new Error('REDIS_URL environment variable is required for catalog-service');
}

const pool = new Pool({
  connectionString: databaseUrl,
  max: 15,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error(JSON.stringify({ level: 'error', service: 'catalog-service', message: 'Unexpected PG pool error', error: err.message }));
});

const redisClient = createClient({
  url: redisUrl,
  socket: {
    reconnectStrategy: (retries) => Math.min(retries * 200, 3000),
  },
});

redisClient.on('error', (err) => {
  console.error(JSON.stringify({ level: 'warn', service: 'catalog-service', message: 'Redis client error', error: err.message }));
});

async function initDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS categories (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        slug VARCHAR(80) UNIQUE NOT NULL,
        name VARCHAR(100) NOT NULL,
        description TEXT,
        icon VARCHAR(40),
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS products (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        slug VARCHAR(120) UNIQUE NOT NULL,
        name VARCHAR(160) NOT NULL,
        brand VARCHAR(100) NOT NULL,
        category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
        price NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
        original_price NUMERIC(10, 2),
        unit VARCHAR(40) NOT NULL,
        stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
        badges TEXT[] NOT NULL DEFAULT '{}',
        rating NUMERIC(2, 1) NOT NULL DEFAULT 4.5,
        review_count INTEGER NOT NULL DEFAULT 0,
        popularity INTEGER NOT NULL DEFAULT 50,
        is_organic BOOLEAN NOT NULL DEFAULT FALSE,
        origin VARCHAR(100),
        description TEXT,
        nutrition_highlights TEXT[] NOT NULL DEFAULT '{}',
        image_url TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_products_category_id ON products(category_id);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_products_popularity ON products(popularity DESC);`);
    await client.query(`CREATE INDEX IF NOT EXISTS idx_products_price ON products(price);`);

    // Seed categories (idempotent)
    const categoryMap = new Map();
    for (const cat of CATEGORIES) {
      const res = await client.query(
        `INSERT INTO categories (slug, name, description, icon, sort_order)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, icon = EXCLUDED.icon, sort_order = EXCLUDED.sort_order
         RETURNING id, slug`,
        [cat.slug, cat.name, cat.description, cat.icon, cat.sortOrder]
      );
      categoryMap.set(res.rows[0].slug, res.rows[0].id);
    }

    // Seed products if absent
    let seededCount = 0;
    for (const p of PRODUCTS) {
      const categoryId = categoryMap.get(p.categorySlug);
      if (!categoryId) continue;
      const imageUrl = `/images/${p.slug}.svg`;
      const res = await client.query(
        `INSERT INTO products (
           slug, name, brand, category_id, price, original_price, unit, stock,
           badges, rating, review_count, popularity, is_organic, origin, description,
           nutrition_highlights, image_url
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         ON CONFLICT (slug) DO NOTHING`,
        [
          p.slug, p.name, p.brand, categoryId, p.price, p.originalPrice, p.unit, p.stock,
          p.badges, p.rating, p.reviewCount, p.popularity, p.isOrganic, p.origin, p.description,
          p.nutritionHighlights, imageUrl,
        ]
      );
      if (res.rowCount > 0) seededCount += 1;
    }

    console.log(JSON.stringify({
      level: 'info',
      service: 'catalog-service',
      message: `Catalog initialized (${CATEGORIES.length} categories, ${seededCount} newly seeded products, ${PRODUCTS.length} total defined)`,
    }));
  } finally {
    client.release();
  }
}

async function initRedis() {
  if (!redisClient.isOpen) {
    await redisClient.connect();
  }
  console.log(JSON.stringify({ level: 'info', service: 'catalog-service', message: 'Connected to Redis cache' }));
}

module.exports = { pool, redisClient, initDatabase, initRedis };
