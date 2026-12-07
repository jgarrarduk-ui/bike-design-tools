// Routes and background jobs with the shop link parked and on. Mocked only.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import express from 'express';

const dbPath = path.join(os.tmpdir(), `creature-shop-link-${process.pid}-${Date.now()}.db`);
process.env.DB_PATH = dbPath;
const ENV_KEYS = [
  'SHOP_LINK_ENABLED', 'WC_URL', 'WC_CONSUMER_KEY', 'WC_CONSUMER_SECRET',
  'WC_PRODUCT_ID', 'WC_PRODUCT_IDS', 'WC_PRODUCT_PRICE', 'WC_WEBHOOK_SECRET',
  'SMTP_PASS', 'RESEND_API_KEY', 'BASE_URL', 'FRAME_DESIGNER_URL',
  'RETENTION_PURGE_DRY_RUN', 'FD_CHANGE_NOTIFY_EMAIL', 'FD_LEAD_TIME',
  'REVIEW_LEAD_TIME_DAYS',
];
for (const key of ENV_KEYS) delete process.env[key];

const require = createRequire(import.meta.url);
const db = require('../db');
const designs = require('../routes/designs');
const webhooks = require('../routes/webhooks');
const woocommerce = require('../services/woocommerce');
const retention = require('../services/retention-purge');
const cleanup = require('../services/unpaid-cleanup');

const PARAMS = { reach: 450, chainstay_length: 430, ht_angle: 64.5 };
const SECRET = 'test-webhook-secret';

const app = express();
app.use('/api/webhooks', webhooks);
app.use(express.json({ limit: '1mb' }));
app.use('/api/designs', designs);

let server;
let calls;
let originalFetch;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function request(method, urlPath, body, headers = {}) {
  const payload = body == null ? null : (typeof body === 'string' ? body : JSON.stringify(body));
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1',
      port: server.address().port,
      path: urlPath,
      method,
      headers: {
        ...(payload ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) } : {}),
        ...headers,
      },
    }, (res) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => {
        const raw = Buffer.concat(chunks).toString('utf8');
        let parsed = raw;
        try { parsed = JSON.parse(raw); } catch { /* keep text */ }
        resolve({ status: res.statusCode, headers: res.headers, body: parsed, raw });
      });
    });
    req.on('error', reject);
    req.end(payload || undefined);
  });
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
const rowFor = (id) => db.prepare('SELECT * FROM designs WHERE id = ?').get(id);
const resendCalls = () => calls.filter((call) => call.href.includes('api.resend.com'));
const wooCalls = () => calls.filter((call) => !call.href.includes('api.resend.com'));

function stubFetch(woo) {
  global.fetch = async (url, opts = {}) => {
    const call = {
      href: String(url),
      method: opts.method || 'GET',
      body: opts.body ? JSON.parse(opts.body) : null,
    };
    calls.push(call);
    if (call.href.includes('api.resend.com')) return json({ id: 'email_test' });
    if (!woo) throw new Error(`no Woo call allowed: ${call.href}`);
    return woo(call);
  };
}

// Each of these throws if the parked path reaches WooCommerce.
async function withWooForbidden(fn) {
  const names = ['createOrder', 'resolveProductIds', 'getOrder'];
  const originals = names.map((name) => woocommerce[name]);
  const hits = [];
  for (const name of names) {
    woocommerce[name] = () => { hits.push(name); throw new Error(`${name} must not run`); };
  }
  try {
    await fn();
  } finally {
    names.forEach((name, i) => { woocommerce[name] = originals[i]; });
  }
  assert.deepEqual(hits, []);
}

function configureShop() {
  Object.assign(process.env, {
    WC_URL: 'https://shop.example',
    WC_CONSUMER_KEY: 'ck_test',
    WC_CONSUMER_SECRET: 'cs_test',
    WC_PRODUCT_IDS: '8634,8635,8636',
    WC_PRODUCT_ID: '8634',
    SMTP_PASS: 're_test',
    BASE_URL: 'https://tools.example',
  });
}

function save(email, extra = {}) {
  return request('POST', '/api/designs', {
    customerName: 'Ada Lovelace',
    customerEmail: email,
    params: PARAMS,
    ...extra,
  });
}

describe('shop link toggle', { concurrency: false }, () => {
  before(async () => {
    originalFetch = global.fetch;
    server = await new Promise((resolve) => {
      const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
    });
  });

  beforeEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
    configureShop();
    calls = [];
    stubFetch(null);
  });

  afterEach(() => {
    global.fetch = originalFetch;
    for (const key of ENV_KEYS) delete process.env[key];
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    for (const suffix of ['', '-wal', '-shm']) {
      try { fs.unlinkSync(dbPath + suffix); } catch { /* already gone */ }
    }
  });

  test('off: a save stores the design, emails the edit link, and never asks Woo', async () => {
    await withWooForbidden(async () => {
      // 9999 is not in the catalogue: productIds is ignored, not validated.
      const res = await save('off-save@example.com', { productIds: [9999] });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, {
        designId: res.body.designId,
        checkoutUrl: null,
        shopLink: false,
        message: 'Design saved.',
      });
      const row = rowFor(res.body.designId);
      assert.equal(row.status, 'pending');
      assert.equal(row.wc_order_id, null);
      assert.equal(row.wc_checkout_url, null);
      assert.equal(row.product_ids, null);
      assert.match(row.resume_token, /^[a-f0-9]{64}$/);
      assert.ok(row.resume_expires_at);

      await settle();
      assert.equal(resendCalls().length, 1);
      assert.equal(wooCalls().length, 0);
      const mail = resendCalls()[0].body;
      const both = mail.text + mail.html;
      assert.ok(mail.text.includes(`design=${row.id}&resume=${row.resume_token}`));
      assert.equal(/checkout/i.test(both), false);
      assert.equal(both.includes('/api/designs/'), false);
      assert.equal(both.includes('delivered within'), false);

      const hydrated = await request('GET', `/api/designs/${row.id}?resume=${row.resume_token}`);
      assert.equal(hydrated.status, 200);
      assert.equal(hydrated.body.checkoutUrl, null);
      assert.deepEqual(hydrated.body.params, PARAMS);
      assert.deepEqual(hydrated.body.productIds, []);
      const bad = await request('GET', `/api/designs/${row.id}?resume=wrong`);
      assert.equal(bad.status, 404);
    });
  });

  test('on: the same save creates the order and emails the checkout link', async () => {
    process.env.SHOP_LINK_ENABLED = '1';
    stubFetch((call) => json({
      id: 7100,
      order_key: 'k7100',
      payment_url: 'https://shop.example/checkout/order-pay/7100/?key=k7100',
    }, call.href.endsWith('/orders') || call.href.endsWith('/notes') ? 201 : 200));
    const res = await save('on-save@example.com', { productIds: [8634] });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['checkoutUrl', 'designId', 'message']);
    assert.match(res.body.checkoutUrl, /order-pay\/7100/);
    assert.equal(res.body.message, 'Design saved. Proceed to checkout.');
    const row = rowFor(res.body.designId);
    assert.equal(row.status, 'checkout_created');
    assert.equal(row.wc_order_id, '7100');
    await settle();
    assert.equal(resendCalls().length, 1);
    assert.ok(resendCalls()[0].body.text.includes(`/api/designs/${row.id}/checkout?resume=`));
    assert.match(resendCalls()[0].body.html, /Take me to checkout/);
  });

  test('on: a body with shopLink false is saved parked, with no Woo order', async () => {
    process.env.SHOP_LINK_ENABLED = '1';
    await withWooForbidden(async () => {
      const res = await save('on-parked-page@example.com', { shopLink: false, productIds: [9999] });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, {
        designId: res.body.designId,
        checkoutUrl: null,
        shopLink: false,
        message: 'Design saved.',
      });
      const row = rowFor(res.body.designId);
      assert.equal(row.status, 'pending');
      assert.equal(row.wc_order_id, null);
      assert.equal(row.wc_checkout_url, null);
      assert.equal(row.product_ids, null);

      await settle();
      assert.equal(resendCalls().length, 1);
      assert.equal(wooCalls().length, 0);
      const mail = resendCalls()[0].body;
      assert.ok(mail.text.includes(`design=${row.id}&resume=${row.resume_token}`));
      assert.equal(/checkout/i.test(mail.text + mail.html), false);
    });
  });

  test('on: only the boolean false parks a save', async () => {
    process.env.SHOP_LINK_ENABLED = '1';
    stubFetch(() => json({
      id: 7150,
      order_key: 'k7150',
      payment_url: 'https://shop.example/checkout/order-pay/7150/?key=k7150',
    }, 201));
    for (const shopLink of [true, 'false', 0, null]) {
      const res = await save('on-not-false@example.com', { shopLink, productIds: [8634] });
      assert.equal(res.status, 200, String(shopLink));
      assert.match(res.body.checkoutUrl, /order-pay\/7150/, String(shopLink));
    }
    await settle();
  });

  test('hydrate drops the stored parts and checkout link only while off', async () => {
    const id = 'parked-hydrate';
    const token = 'ef'.repeat(32);
    const link = 'https://shop.example/checkout/order-pay/13/';
    db.prepare(`
      INSERT INTO designs (id, customer_name, customer_email, params, status, resume_token, product_ids, wc_order_id, wc_checkout_url, resume_expires_at)
      VALUES (?, 'Ada', 'parked-hydrate@example.com', ?, 'checkout_created', ?, '[8634]', '13', ?, datetime('now', '+1 day'))
    `).run(id, JSON.stringify(PARAMS), token, link);

    const off = await request('GET', `/api/designs/${id}?resume=${token}`);
    assert.equal(off.status, 200);
    assert.deepEqual(off.body.productIds, []);
    assert.equal(off.body.checkoutUrl, null);
    assert.deepEqual(off.body.params, PARAMS);

    process.env.SHOP_LINK_ENABLED = '1';
    const on = await request('GET', `/api/designs/${id}?resume=${token}`);
    assert.deepEqual(on.body.productIds, [8634]);
    assert.equal(on.body.checkoutUrl, link);
    db.prepare('DELETE FROM designs WHERE id = ?').run(id);
  });

  test('off: an old checkout link gets a 410 page with no token and no Woo call', async () => {
    const id = 'parked-old-link';
    const token = 'cd'.repeat(32);
    db.prepare(`
      INSERT INTO designs (id, customer_name, customer_email, params, status, resume_token, wc_order_id, wc_checkout_url)
      VALUES (?, 'Ada', 'old-link@example.com', '{}', 'checkout_created', ?, '12', 'https://shop.example/checkout/order-pay/12/')
    `).run(id, token);

    await withWooForbidden(async () => {
      for (const urlPath of [
        `/api/designs/${id}/checkout?resume=${token}`,
        `/api/designs/${id}/checkout`,
        '/api/designs/no-such-design/checkout?resume=%3Cscript%3E',
      ]) {
        const res = await request('GET', urlPath);
        assert.equal(res.status, 410, urlPath);
        assert.match(res.headers['content-type'], /^text\/html/);
        assert.equal(res.headers.location, undefined);
        assert.match(res.raw, /Shop ordering is paused\. Your design is saved\. Open the edit link in your email to keep working on it\./);
        assert.match(res.raw, /href="https:\/\/creaturecycles\.co\.uk\/apps\/frame-designer\.html"/);
        assert.equal(res.raw.includes(token), false);
        assert.equal(res.raw.includes('<script'), false);
        assert.equal(res.raw.includes('old-link@example.com'), false);
      }

      process.env.FRAME_DESIGNER_URL = "https://example.test/a'b&c?resume=nope#frag";
      const escaped = await request('GET', `/api/designs/${id}/checkout`);
      assert.match(escaped.raw, /href="https:\/\/example\.test\/a&#39;b&amp;c"/);

      for (const bad of ['javascript:alert(1)', 'not a url']) {
        process.env.FRAME_DESIGNER_URL = bad;
        const res = await request('GET', `/api/designs/${id}/checkout`);
        assert.equal(res.status, 410);
        assert.match(res.raw, /href="https:\/\/creaturecycles\.co\.uk\/apps\/frame-designer\.html"/);
      }
    });
    assert.equal(calls.length, 0);
  });

  test('off: a paid webhook, signed or not, is acknowledged and does nothing', async () => {
    process.env.WC_WEBHOOK_SECRET = SECRET;
    const id = 'parked-webhook';
    db.prepare(`
      INSERT INTO designs (id, customer_name, customer_email, params, status, wc_order_id)
      VALUES (?, 'Ada', 'parked-webhook@example.com', '{}', 'checkout_created', '7200')
    `).run(id);
    const before = rowFor(id);
    const body = JSON.stringify({ id: 7200, status: 'processing' });
    const signature = crypto.createHmac('sha256', SECRET).update(body).digest('base64');

    await withWooForbidden(async () => {
      for (const headers of [{ 'x-wc-webhook-signature': signature }, {}]) {
        const res = await request('POST', '/api/webhooks/woocommerce/order-updated', body, headers);
        assert.equal(res.status, 200);
        assert.deepEqual(res.body, { received: true, ignored: 'shop-link-paused' });
      }
      await settle();
    });
    assert.deepEqual(rowFor(id), before);
    assert.equal(calls.length, 0);
  });

  test('off: the retention purge still asks Woo and still aborts when it cannot', async () => {
    db.prepare(`
      INSERT INTO designs (id, created_at, customer_name, customer_email, params, status, wc_order_id, resume_expires_at)
      VALUES ('parked-purge', datetime('now', '-400 days'), 'Ada', 'parked-purge@example.com', '{}', 'pending', '7300', datetime('now', '-1 day'))
    `).run();
    stubFetch(() => json({ message: 'shop down' }, 500));
    const result = await retention.run();
    assert.equal(result.aborted, true);
    assert.ok(wooCalls().length > 0);
    assert.equal(wooCalls().every((call) => call.method === 'GET'), true);
    assert.equal(rowFor('parked-purge').customer_email, 'parked-purge@example.com');
    assert.equal(rowFor('parked-purge').anonymised_at, null);
    db.prepare("DELETE FROM designs WHERE id = 'parked-purge'").run();
  });

  test('off: unpaid cleanup still cancels the pending order', async () => {
    db.prepare(`
      INSERT INTO designs (id, created_at, customer_name, customer_email, params, status, wc_order_id, resume_expires_at)
      VALUES ('parked-cleanup', datetime('now', '-100 days'), 'Ada', 'parked-cleanup@example.com', '{}', 'checkout_created', '7400', datetime('now', '-1 day'))
    `).run();
    stubFetch((call) => json({ id: 7400, status: call.method === 'PUT' ? 'cancelled' : 'pending' }));
    const result = await cleanup.run();
    assert.ok(result.expired.some((row) => row.designId === 'parked-cleanup'));
    assert.ok(wooCalls().some((call) => call.method === 'PUT' && call.href.endsWith('/orders/7400')));
    assert.equal(rowFor('parked-cleanup').status, 'expired');
  });

  for (const flag of [undefined, '1']) {
    test(`Request a change works with the flag ${flag ? 'on' : 'off'}`, async () => {
      if (flag) process.env.SHOP_LINK_ENABLED = flag;
      const id = `change-${flag || 'off'}`;
      db.prepare(`
        INSERT INTO designs (id, customer_name, customer_email, params, status, wc_order_id, product_ids, revision)
        VALUES (?, 'Ada', 'change@example.com', ?, 'paid', '42', '[8634]', 0)
      `).run(id, JSON.stringify(PARAMS));
      stubFetch((call) => {
        assert.ok(call.href.includes('/wp-json/creature-fd/v1/change'), call.href);
        return json({
          ok: true,
          unchanged: false,
          designId: id,
          orderId: 42,
          productIds: [8634],
          geometrySummary: 'Reach: 450mm',
          oldGeometry: 'Reach: 450mm',
          newGeometry: 'Reach: 460mm',
          revision: call.method === 'POST' ? 1 : 0,
          status: 'processing',
        });
      });
      const open = await request('GET', `/api/designs/${id}?change=${'a'.repeat(64)}`);
      assert.equal(open.status, 200);
      assert.equal(open.body.mode, 'amend');
      const saved = await request('POST', `/api/designs/${id}/revision`, {
        change: 'a'.repeat(64),
        params: { ...PARAMS, reach: 460 },
        productIds: [8634],
      });
      assert.equal(saved.status, 200);
      assert.equal(saved.body.revision, 1);
      assert.equal(JSON.parse(rowFor(id).params).reach, 460);
    });
  }
});

function freePort() {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}

// index.js listens on import, so health runs in a child process. cwd is the
// temp directory, so no local env file is loaded.
async function bootAndReadHealth(flag) {
  const port = await freePort();
  const childDb = `${dbPath}.health-${port}`;
  const env = {
    PATH: process.env.PATH,
    PORT: String(port),
    DB_PATH: childDb,
    RETENTION_PURGE_INTERVAL_HOURS: '0',
  };
  if (flag) env.SHOP_LINK_ENABLED = flag;
  const index = fileURLToPath(new URL('../index.js', import.meta.url));
  const child = spawn(process.execPath, [index], { cwd: os.tmpdir(), env });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  try {
    for (let i = 0; i < 100 && !output.includes('Shop link'); i += 1) {
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    const res = await fetch(`http://127.0.0.1:${port}/api/health`);
    return { health: await res.json(), output };
  } finally {
    child.kill();
    for (const suffix of ['', '-wal', '-shm']) {
      try { fs.unlinkSync(childDb + suffix); } catch { /* already gone */ }
    }
  }
}

test('health and the startup log report the flag', async () => {
  const off = await bootAndReadHealth(undefined);
  assert.equal(off.health.shopLink, false);
  assert.equal(off.health.status, 'ok');
  assert.deepEqual(Object.keys(off.health).sort(), ['email', 'shopLink', 'status', 'ts', 'woocommerce']);
  assert.match(off.output, /Shop link +: off/);
  const on = await bootAndReadHealth('1');
  assert.equal(on.health.shopLink, true);
  assert.match(on.output, /Shop link +: on/);
});
