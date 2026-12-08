'use strict';

require('dotenv').config();

const express = require('express');
const path    = require('path');
const { configuredOrigins, createCorsMiddleware } = require('./cors');

const designsRouter   = require('./routes/designs');
const pricesRouter    = require('./routes/prices');
const webhooksRouter  = require('./routes/webhooks');
const downloadRouter  = require('./routes/download');
const reviewRouter    = require('./routes/review');
const adminRouter     = require('./routes/admin');
const email           = require('./services/email');
const { isShopLinkEnabled } = require('./services/shop-link');
const { scheduleUnpaidCleanup } = require('./services/unpaid-cleanup');
const { scheduleRetentionPurge } = require('./services/retention-purge');

const app  = express();
const PORT = process.env.PORT || 3001;

// ── CORS ─────────────────────────────────────────────────────────────────────
// Exact origin match. A prefix such as https://creaturecycles.co.uk.evil.com
// is refused without a 500. Localhost is included only in development.
const allowedOrigins = configuredOrigins();
app.use(createCorsMiddleware(allowedOrigins));

// ── Body parsing ──────────────────────────────────────────────────────────────
// Webhooks route uses express.raw() inline (to preserve raw body for HMAC)
app.use('/api/webhooks', webhooksRouter);

// All other routes use JSON
app.use(express.json({ limit: '10mb' })); // 10 MB for PDF base64 payloads

// ── API routes ────────────────────────────────────────────────────────────────
app.use('/api/designs',  designsRouter);
// Same CORS middleware as the other routes, so the Frame Designer origin is allowed.
app.use('/api/prices',   pricesRouter);
app.use('/api/download', downloadRouter);
app.use('/api/review',   reviewRouter);
app.use('/api/admin',    adminRouter);

// ── Health check ──────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    status:      'ok',
    woocommerce: !!(process.env.WC_URL && process.env.WC_CONSUMER_KEY),
    email:       email.isConfigured(),
    shopLink:    isShopLinkEnabled(),
    ts:          new Date().toISOString(),
  });
});

// ── Admin panel ───────────────────────────────────────────────────────────────
app.get('/admin', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// ── Serve static frontend ─────────────────────────────────────────────────────
// In production, serve the index.html from the project root.
// In development, you can run a separate static server (e.g. `npx serve ..`).
const frontendDir = path.resolve(__dirname, '..');
app.use(express.static(frontendDir, { index: 'index.html' }));

// SPA fallback — send index.html for any unmatched GET
app.get('*', (_req, res) => {
  res.sendFile(path.join(frontendDir, 'index.html'));
});

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err.message);
  res.status(500).json({ error: 'Internal server error.' });
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  console.log(`Creature Cycles backend listening on port ${PORT}`);
  console.log(`  WooCommerce : ${process.env.WC_URL   || '(not configured)'}`);
  console.log(`  Email       : ${email.isConfigured() ? 'Resend API' : '(SMTP_PASS / RESEND_API_KEY not set)'}`);
  console.log(`  DB          : ${process.env.DB_PATH   || './data/designs.db'}`);
  console.log(`  Shop link   : ${isShopLinkEnabled() ? 'on' : 'off'}`);
  adminRouter.warnIfAdminUnconfigured();
  scheduleUnpaidCleanup();
  scheduleRetentionPurge();
});
