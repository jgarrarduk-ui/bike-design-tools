import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import express from 'express';

const require = createRequire(import.meta.url);
const { isShopLinkEnabled } = require('../services/shop-link');
const prices = require('../services/prices');
const pricesRouter = require('../routes/prices');

function setFlag(value) {
  if (value === undefined) delete process.env.SHOP_LINK_ENABLED;
  else process.env.SHOP_LINK_ENABLED = value;
}

test('only 1, true, yes, and on switch the shop link on, read at call time', () => {
  for (const value of ['1', 'true', 'TRUE', 'YES', ' on ', 'On\n']) {
    setFlag(value);
    assert.equal(isShopLinkEnabled(), true, JSON.stringify(value));
  }
  for (const value of [undefined, '', '  ', '0', 'false', 'no', 'off', 'garbage', '2', 'enabled']) {
    setFlag(value);
    assert.equal(isShopLinkEnabled(), false, JSON.stringify(value));
  }
  setFlag(undefined);
});

test('parked GET /api/prices is 503 shop_paused and never reads the catalogue', async () => {
  setFlag(undefined);
  const app = express();
  app.use('/api/prices', pricesRouter);
  const server = await new Promise((resolve) => {
    const listening = app.listen(0, '127.0.0.1', () => resolve(listening));
  });
  const originalFetch = global.fetch;
  const originalGet = prices.getPrices;
  let reads = 0;
  global.fetch = async () => { reads += 1; throw new Error('no Woo call allowed'); };
  prices.getPrices = async () => { reads += 1; throw new Error('getPrices must not run'); };
  try {
    const res = await new Promise((resolve, reject) => {
      http.get({ hostname: '127.0.0.1', port: server.address().port, path: '/api/prices' }, (incoming) => {
        const chunks = [];
        incoming.on('data', (chunk) => chunks.push(chunk));
        incoming.on('end', () => resolve({
          status: incoming.statusCode,
          headers: incoming.headers,
          body: JSON.parse(Buffer.concat(chunks).toString('utf8')),
        }));
      }).on('error', reject);
    });
    assert.equal(res.status, 503);
    assert.deepEqual(res.body, { error: 'shop_paused' });
    assert.equal(res.headers['cache-control'], 'no-store');
    assert.equal(reads, 0);
  } finally {
    global.fetch = originalFetch;
    prices.getPrices = originalGet;
    await new Promise((resolve) => server.close(resolve));
  }
});
