const { Pool } = require('pg');
const bcrypt = require('bcryptjs');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is required for auth-service');
}

const pool = new Pool({
  connectionString: databaseUrl,
  max: 10,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error(JSON.stringify({ level: 'error', service: 'auth-service', message: 'Unexpected PG pool error', error: err.message }));
});

async function initDatabase() {
  const client = await pool.connect();
  try {
    await client.query(`CREATE EXTENSION IF NOT EXISTS pgcrypto;`);

    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        full_name VARCHAR(120) NOT NULL,
        email VARCHAR(255) UNIQUE NOT NULL,
        password_hash TEXT NOT NULL,
        phone VARCHAR(30),
        role VARCHAR(20) NOT NULL DEFAULT 'customer',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`
      CREATE TABLE IF NOT EXISTS addresses (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        label VARCHAR(40) NOT NULL DEFAULT 'Home',
        recipient_name VARCHAR(120) NOT NULL,
        street VARCHAR(255) NOT NULL,
        apt_suite VARCHAR(80),
        city VARCHAR(100) NOT NULL,
        state VARCHAR(40) NOT NULL,
        zip_code VARCHAR(20) NOT NULL,
        delivery_instructions TEXT,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);

    await client.query(`CREATE INDEX IF NOT EXISTS idx_addresses_user_id ON addresses(user_id);`);

    // Seed a demo shopper account if it does not already exist
    const demoEmail = 'demo@metromart.com';
    const existing = await client.query('SELECT id FROM users WHERE email = $1', [demoEmail]);
    if (existing.rowCount === 0) {
      const passwordHash = await bcrypt.hash('MetroMart123!', 10);
      const userRes = await client.query(
        `INSERT INTO users (full_name, email, password_hash, phone, role)
         VALUES ($1, $2, $3, $4, 'customer')
         RETURNING id`,
        ['Alex Morgan', demoEmail, passwordHash, '(415) 555-0148']
      );
      const userId = userRes.rows[0].id;
      await client.query(
        `INSERT INTO addresses (user_id, label, recipient_name, street, apt_suite, city, state, zip_code, delivery_instructions, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, true)`,
        [userId, 'Home', 'Alex Morgan', '742 Evergreen Terrace', 'Apt 4B', 'San Francisco', 'CA', '94107', 'Leave at front porch', ]
      );
      await client.query(
        `INSERT INTO addresses (user_id, label, recipient_name, street, apt_suite, city, state, zip_code, delivery_instructions, is_default)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, false)`,
        [userId, 'Office', 'Alex Morgan', '500 Howard Street', 'Suite 1200', 'San Francisco', 'CA', '94105', 'Drop off at reception desk']
      );
      console.log(JSON.stringify({ level: 'info', service: 'auth-service', message: 'Seeded demo user account (demo@metromart.com)' }));
    }
  } finally {
    client.release();
  }
}

module.exports = { pool, initDatabase };
