const { Pool } = require('pg');

let pool = null;
let schemaReadyPromise = null;

function getConnectionString() {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
}

function isDatabaseConfigured() {
  return Boolean(getConnectionString());
}

function getPool() {
  if (pool) return pool;
  const connectionString = getConnectionString();
  if (!connectionString) {
    const err = new Error('DATABASE_URL manquante dans les variables d’environnement.');
    err.statusCode = 503;
    throw err;
  }

  const hostname = new URL(connectionString).hostname.toLowerCase();
  const isLocal =
    hostname === 'localhost' ||
    hostname === '::1' ||
    hostname === '[::1]' ||
    /^127(?:\.\d{1,3}){3}$/.test(hostname);
  pool = new Pool({
    connectionString,
    ssl: isLocal ? false : { rejectUnauthorized: true },
    max: 5,
  });
  return pool;
}

/**
 * Initialise les tables PostgreSQL si elles n'existent pas encore.
 */
async function ensureSchema() {
  if (!schemaReadyPromise) {
    schemaReadyPromise = (async () => {
      const db = getPool();
      await db.query(`
        CREATE TABLE IF NOT EXISTS dishes (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          short_name TEXT NOT NULL,
          price INTEGER NOT NULL CHECK (price > 0),
          category TEXT NOT NULL DEFAULT 'local',
          period TEXT NOT NULL DEFAULT 'Menu du jour',
          badge TEXT NOT NULL DEFAULT 'Menu du jour',
          prep_time TEXT NOT NULL DEFAULT 'Prêt en 15 min',
          description TEXT NOT NULL DEFAULT '',
          image_url TEXT NOT NULL DEFAULT '',
          image_public_id TEXT NOT NULL DEFAULT '',
          image_url_2 TEXT NOT NULL DEFAULT '',
          image_public_id_2 TEXT NOT NULL DEFAULT '',
          alt TEXT NOT NULL DEFAULT '',
          active BOOLEAN NOT NULL DEFAULT TRUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE dishes ADD COLUMN IF NOT EXISTS image_url_2 TEXT NOT NULL DEFAULT '';
        ALTER TABLE dishes ADD COLUMN IF NOT EXISTS image_public_id_2 TEXT NOT NULL DEFAULT '';

        CREATE TABLE IF NOT EXISTS orders (
          id SERIAL PRIMARY KEY,
          order_code TEXT NOT NULL UNIQUE,
          client_name TEXT NOT NULL,
          client_phone TEXT NOT NULL DEFAULT '',
          client_address TEXT NOT NULL,
          client_note TEXT NOT NULL DEFAULT '',
          items JSONB NOT NULL,
          subtotal INTEGER NOT NULL CHECK (subtotal >= 0),
          delivery_fee INTEGER NOT NULL DEFAULT 0,
          total INTEGER NOT NULL CHECK (total >= 0),
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        CREATE TABLE IF NOT EXISTS event_videos (
          id SERIAL PRIMARY KEY,
          title TEXT NOT NULL CHECK (char_length(title) BETWEEN 1 AND 120),
          public_id TEXT NOT NULL UNIQUE,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );

        ALTER TABLE orders ALTER COLUMN delivery_fee SET DEFAULT 0;

        CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders (created_at DESC);
      `);
    })().catch((err) => {
      schemaReadyPromise = null;
      throw err;
    });
  }
  return schemaReadyPromise;
}

function mapDishRow(row) {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    price: row.price,
    category: row.category,
    period: row.period,
    badge: row.badge,
    prepTime: row.prep_time,
    description: row.description,
    image: row.image_url,
    images: [row.image_url, row.image_url_2].filter(Boolean),
    imagePublicId: row.image_public_id,
    alt: row.alt || row.name,
    active: row.active,
    createdAt: row.created_at,
  };
}

function mapOrderRow(row) {
  return {
    id: row.id,
    orderCode: row.order_code,
    clientName: row.client_name,
    clientPhone: row.client_phone,
    clientAddress: row.client_address,
    clientNote: row.client_note,
    items: row.items,
    subtotal: row.subtotal,
    deliveryFee: row.delivery_fee,
    total: row.total,
    createdAt: row.created_at,
  };
}

module.exports = {
  isDatabaseConfigured,
  getPool,
  ensureSchema,
  mapDishRow,
  mapOrderRow,
};
