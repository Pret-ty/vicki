require('dotenv').config();
const express = require('express');
const multer = require('multer');
const {
  isDatabaseConfigured,
  getPool,
  ensureSchema,
  mapDishRow,
  mapOrderRow,
} = require('../lib/db');
const {
  getAdminPassword,
  safeEqual,
  signSessionToken,
  isAdminAuthenticated,
  setSessionCookie,
  clearSessionCookie,
  requireAdmin,
} = require('../lib/auth');
const {
  isCloudinaryConfigured,
  uploadImageBuffer,
  destroyImage,
  createVideoUploadSignature,
  isEventVideoPublicId,
  getVideoPlaybackUrl,
  destroyVideo,
} = require('../lib/cloudinary');

const app = express();
const MAX_EVENT_VIDEOS = 5;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 4 * 1024 * 1024 },
});

app.use(express.json({ limit: '1mb' }));

// État de santé de l'API (utile pour vérifier la config Vercel / Neon / Cloudinary)
app.get('/api/health', async (req, res) => {
  let dbConnected = false;
  if (isDatabaseConfigured()) {
    try {
      await ensureSchema();
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
  }
  res.json({
    ok: true,
    databaseConfigured: isDatabaseConfigured(),
    databaseConnected: dbConnected,
    cloudinaryConfigured: isCloudinaryConfigured(),
    adminConfigured: Boolean(getAdminPassword()),
  });
});

/* =========================================================
 * Authentification Espace Vicky
 * ========================================================= */
app.get('/api/auth/me', (req, res) => {
  res.json({
    authenticated: isAdminAuthenticated(req),
    adminConfigured: Boolean(getAdminPassword()),
  });
});

app.post('/api/auth/login', (req, res) => {
  const configured = getAdminPassword();
  if (!configured) {
    return res.status(503).json({
      error: 'ADMIN_PASSWORD non configuré dans les variables d’environnement.',
    });
  }
  const password = String(req.body?.password || '');
  if (!password || !safeEqual(password, configured)) {
    return res.status(401).json({ error: 'Mot de passe incorrect.' });
  }
  const token = signSessionToken();
  setSessionCookie(req, res, token);
  return res.json({ authenticated: true });
});

app.post('/api/auth/logout', (req, res) => {
  clearSessionCookie(req, res);
  res.json({ authenticated: false });
});

/* =========================================================
 * Gestion des plats (/api/dishes)
 * ========================================================= */
app.get('/api/dishes', async (req, res, next) => {
  try {
    await ensureSchema();
    const db = getPool();
    const includeInactive = req.query.all === 'true' && isAdminAuthenticated(req);
    const query = includeInactive
      ? 'SELECT * FROM dishes ORDER BY created_at DESC'
      : "SELECT * FROM dishes WHERE active = TRUE OR period = 'Semaine' ORDER BY created_at DESC";
    const { rows } = await db.query(query);
    res.json({ dishes: rows.map(mapDishRow) });
  } catch (err) {
    next(err);
  }
});

app.get('/api/event-videos', async (req, res, next) => {
  try {
    await ensureSchema();
    const db = getPool();
    const { rows } = await db.query(
      'SELECT id, title, public_id, created_at FROM event_videos ORDER BY created_at DESC'
    );
    res.json({
      maxVideos: MAX_EVENT_VIDEOS,
      videos: rows.map((row) => ({
        id: row.id,
        title: row.title,
        url: getVideoPlaybackUrl(row.public_id),
        createdAt: row.created_at,
      })),
    });
  } catch (err) {
    next(err);
  }
});

app.post('/api/event-videos/upload-signature', requireAdmin, async (req, res, next) => {
  try {
    await ensureSchema();
    const db = getPool();
    const { rows } = await db.query('SELECT COUNT(*)::int AS count FROM event_videos');
    if (rows[0].count >= MAX_EVENT_VIDEOS) {
      return res.status(409).json({ error: 'Limite de 5 vidéos atteinte. Supprimez-en une avant un nouvel envoi.' });
    }
    res.json(createVideoUploadSignature());
  } catch (err) {
    next(err);
  }
});

app.post('/api/event-videos', requireAdmin, async (req, res, next) => {
  let cleanupPublicId = '';
  let client = null;
  let transactionOpen = false;
  try {
    const title = String(req.body?.title || '').trim();
    const publicId = String(req.body?.publicId || '').trim();
    if (!title || title.length > 120 || !isEventVideoPublicId(publicId)) {
      return res.status(400).json({ error: 'Titre et vidéo événementielle valides requis.' });
    }

    cleanupPublicId = publicId;
    await ensureSchema();
    const videoUrl = getVideoPlaybackUrl(publicId);
    client = await getPool().connect();
    await client.query('BEGIN');
    transactionOpen = true;
    await client.query('LOCK TABLE event_videos IN EXCLUSIVE MODE');
    const { rows: countRows } = await client.query('SELECT COUNT(*)::int AS count FROM event_videos');
    if (countRows[0].count >= MAX_EVENT_VIDEOS) {
      await client.query('ROLLBACK');
      transactionOpen = false;
      await destroyVideo(publicId);
      cleanupPublicId = '';
      return res.status(409).json({ error: 'Limite de 5 vidéos atteinte. Supprimez-en une avant un nouvel envoi.' });
    }
    const { rows } = await client.query(
      'INSERT INTO event_videos (title, public_id) VALUES ($1, $2) RETURNING id, title, public_id, created_at',
      [title, publicId]
    );
    await client.query('COMMIT');
    transactionOpen = false;
    cleanupPublicId = '';
    res.status(201).json({
      video: {
        id: rows[0].id,
        title: rows[0].title,
        url: videoUrl,
        createdAt: rows[0].created_at,
      },
    });
  } catch (err) {
    if (client && transactionOpen) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('[vidéo événementielle] Annulation de transaction impossible.', rollbackError);
      }
    }
    if (cleanupPublicId && err.code !== '23505') {
      try {
        await destroyVideo(cleanupPublicId);
      } catch (cleanupError) {
        console.error('[vidéo événementielle] Nettoyage Cloudinary impossible', {
          publicId: cleanupPublicId,
          error: cleanupError.message,
        });
      }
    }
    next(err);
  } finally {
    client?.release();
  }
});

app.delete('/api/event-videos/:id', requireAdmin, async (req, res, next) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return res.status(400).json({ error: 'Identifiant de vidéo invalide.' });
    }

    await ensureSchema();
    const db = getPool();
    const { rows } = await db.query(
      'SELECT public_id FROM event_videos WHERE id = $1',
      [id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Vidéo événementielle introuvable.' });
    }

    await destroyVideo(rows[0].public_id);
    await db.query('DELETE FROM event_videos WHERE id = $1', [id]);
    res.json({ deleted: true, id });
  } catch (err) {
    next(err);
  }
});

app.post(
  '/api/dishes',
  requireAdmin,
  upload.fields([{ name: 'images', maxCount: 2 }, { name: 'image', maxCount: 1 }]),
  async (req, res, next) => {
    const uploadedImages = [];
    try {
      await ensureSchema();
      const db = getPool();

      const name = String(req.body?.name || '').trim();
      const price = Number(req.body?.price);
      const period = String(req.body?.period || '');
      const category = String(req.body?.category || '');
      const prepTime =
        String(req.body?.prepTime || '').trim() ||
        (period === 'Semaine' ? 'Sur commande' : 'Prêt en 15 min');
      const description =
        String(req.body?.description || '').trim() ||
        'Plat maison préparé par Vicky avec des ingrédients frais du marché.';

      if (
        !name ||
        !Number.isInteger(price) ||
        price < 100 ||
        !['Menu du jour', 'Semaine'].includes(period) ||
        !['local', 'grill'].includes(category)
      ) {
        return res.status(400).json({ error: 'Nom, prix, période et catégorie valides requis.' });
      }

      const imageUrls = [String(req.body?.imageUrl || '').trim(), ''];
      const imagePublicIds = ['', ''];
      const imageFiles = [...(req.files?.images || []), ...(req.files?.image || [])];
      if (imageFiles.length === 0) {
        return res.status(400).json({ error: 'Ajoutez au moins une photo du plat.' });
      }
      if (imageFiles.length > 2) {
        return res.status(400).json({ error: 'Vous pouvez ajouter au maximum 2 photos.' });
      }
      for (const [index, file] of imageFiles.entries()) {
        const uploaded = await uploadImageBuffer(file.buffer, name);
        uploadedImages.push(uploaded);
        imageUrls[index] = uploaded.url;
        imagePublicIds[index] = uploaded.publicId;
      }

      const id = 'plat-' + Date.now();
      const { rows } = await db.query(
        `INSERT INTO dishes
          (id, name, short_name, price, category, period, badge, prep_time, description, image_url, image_public_id, image_url_2, image_public_id_2, alt, active)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, TRUE)
         RETURNING *`,
        [id, name, name, price, category, period, period, prepTime, description, imageUrls[0], imagePublicIds[0], imageUrls[1], imagePublicIds[1], name]
      );

      uploadedImages.length = 0;
      res.status(201).json({ dish: mapDishRow(rows[0]) });
    } catch (err) {
      await Promise.all(uploadedImages.map((image) => destroyImage(image.publicId)));
      next(err);
    }
  }
);

app.patch('/api/dishes/:id', requireAdmin, async (req, res, next) => {
  try {
    await ensureSchema();
    const db = getPool();
    const { id } = req.params;

    const updates = [];
    const values = [];
    let idx = 1;

    if (typeof req.body?.active === 'boolean') {
      updates.push(`active = $${idx++}`);
      values.push(req.body.active);
    }
    if (req.body?.price !== undefined) {
      const price = parseInt(req.body.price, 10);
      if (!Number.isFinite(price) || price <= 0) {
        return res.status(400).json({ error: 'Prix invalide.' });
      }
      updates.push(`price = $${idx++}`);
      values.push(price);
    }
    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      const cleanName = req.body.name.trim();
      updates.push(`name = $${idx++}`);
      values.push(cleanName);
      updates.push(`short_name = $${idx++}`);
      values.push(cleanName);
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'Aucune modification fournie.' });
    }

    values.push(id);
    const { rows } = await db.query(
      `UPDATE dishes SET ${updates.join(', ')} WHERE id = $${idx} RETURNING *`,
      values
    );

    if (rows.length === 0) {
      return res.status(404).json({ error: 'Plat introuvable.' });
    }
    res.json({ dish: mapDishRow(rows[0]) });
  } catch (err) {
    next(err);
  }
});

app.delete('/api/dishes/:id', requireAdmin, async (req, res, next) => {
  try {
    await ensureSchema();
    const db = getPool();
    const { rows } = await db.query('DELETE FROM dishes WHERE id = $1 RETURNING *', [req.params.id]);
    if (rows.length === 0) {
      return res.status(404).json({ error: 'Plat introuvable.' });
    }
    await Promise.all([
      destroyImage(rows[0].image_public_id),
      destroyImage(rows[0].image_public_id_2),
    ]);
    res.json({ deleted: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

/* =========================================================
 * Commandes WhatsApp & Historique (/api/orders)
 * ========================================================= */
app.post('/api/orders', async (req, res, next) => {
  try {
    await ensureSchema();
    const db = getPool();

    const clientName = String(req.body?.clientName || '').trim();
    const clientPhone = String(req.body?.clientPhone || '').trim();
    const clientAddress = String(req.body?.clientAddress || '').trim();
    const clientNote = String(req.body?.clientNote || '').trim();
    const requestedItems = Array.isArray(req.body?.items) ? req.body.items : [];

    if (!clientName || !clientAddress) {
      return res.status(400).json({ error: 'Votre nom et votre adresse sont requis.' });
    }
    if (requestedItems.length === 0) {
      return res.status(400).json({ error: 'Votre panier est vide.' });
    }

    const ids = requestedItems.map((i) => String(i.dishId || '')).filter(Boolean);
    const { rows: dishRows } = await db.query('SELECT * FROM dishes WHERE id = ANY($1::text[])', [ids]);
    const dishMap = new Map(dishRows.map((r) => [r.id, r]));

    const resolvedItems = [];
    let subtotal = 0;

    for (const entry of requestedItems) {
      const dish = dishMap.get(String(entry.dishId || ''));
      const qty = Math.max(0, Math.min(20, parseInt(entry.qty, 10) || 0));
      if (!dish || qty <= 0) continue;
      const lineTotal = dish.price * qty;
      subtotal += lineTotal;
      resolvedItems.push({
        dishId: dish.id,
        name: dish.short_name || dish.name,
        unitPrice: dish.price,
        qty,
        lineTotal,
      });
    }

    if (resolvedItems.length === 0) {
      return res.status(400).json({ error: 'Aucun plat valide dans le panier.' });
    }

    const deliveryFee = 0;
    const total = subtotal + deliveryFee;
    const tempCode = 'TMP-' + Date.now() + '-' + Math.floor(Math.random() * 1000);

    const { rows: inserted } = await db.query(
      `INSERT INTO orders
        (order_code, client_name, client_phone, client_address, client_note, items, subtotal, delivery_fee, total)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9)
       RETURNING id`,
      [
        tempCode,
        clientName,
        clientPhone,
        clientAddress,
        clientNote,
        JSON.stringify(resolvedItems),
        subtotal,
        deliveryFee,
        total,
      ]
    );

    const id = inserted[0].id;
    const orderCode = 'VFE-' + String(id).padStart(4, '0');
    const { rows: updated } = await db.query(
      'UPDATE orders SET order_code = $1 WHERE id = $2 RETURNING *',
      [orderCode, id]
    );

    res.status(201).json({ order: mapOrderRow(updated[0]) });
  } catch (err) {
    next(err);
  }
});

app.get('/api/orders', requireAdmin, async (req, res, next) => {
  try {
    await ensureSchema();
    const db = getPool();
    const { rows } = await db.query('SELECT * FROM orders ORDER BY created_at DESC LIMIT 100');
    res.json({ orders: rows.map(mapOrderRow) });
  } catch (err) {
    next(err);
  }
});

app.use('/api', (err, req, res, next) => {
  const status = err.statusCode || (err.name === 'MulterError' ? 400 : 500);
  res.status(status).json({
    error: err.message || 'Erreur serveur interne.',
  });
});

module.exports = app;
