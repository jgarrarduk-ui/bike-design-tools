import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import test from 'node:test';

const require = createRequire(import.meta.url);
const FrameShop = require('../frame-shop.js');

const PARAMS = { reach: 450, chainstay_length: 430, ht_angle: 64.5 };

test('default selection is BB yoke and SS yoke', () => {
  assert.deepEqual(FrameShop.defaultProductIds(), [8634, 8635]);
  assert.equal(FrameShop.PARTS.find(part => part.id === 8636).unavailable, true);
  assert.equal(FrameShop.PARTS.some(part => part.id === 8637), false);
});

test('picker ticks BB and SS by default and disables dropouts', () => {
  const rows = FrameShop.pickerRows();
  const byId = Object.fromEntries(rows.map(row => [row.id, row]));
  assert.equal(rows.length, 3);
  assert.equal(byId[8634].checked, true);
  assert.equal(byId[8634].disabled, false);
  assert.equal(byId[8634].name, 'BB yoke');
  assert.equal(byId[8635].checked, true);
  assert.equal(byId[8635].disabled, false);
  assert.equal(byId[8635].name, 'SS yoke');
  assert.equal(byId[8636].checked, false);
  assert.equal(byId[8636].disabled, true);
  assert.equal(byId[8636].name, 'Dropouts');

  const kept = FrameShop.pickerRows([8635, 8636, 8635]);
  const keptById = Object.fromEntries(kept.map(row => [row.id, row]));
  assert.equal(keptById[8634].checked, false);
  assert.equal(keptById[8635].checked, true);
  assert.equal(keptById[8636].checked, false);
  assert.equal(keptById[8636].disabled, true);
  assert.equal(FrameShop.pickerRows([]).some(row => row.checked), false);
});

test('dropouts and unknown ids are never sent', () => {
  assert.deepEqual(FrameShop.productIdsFromSelection([8636, 8634, 9999, 8634]), [8634]);
  assert.deepEqual(FrameShop.productIdsFromSelection([8634, 8635, 8636]), [8634, 8635]);
  assert.deepEqual(FrameShop.productIdsFromSelection([8636]), []);
  assert.deepEqual(FrameShop.productIdsFromSelection([8637]), []);
  assert.deepEqual(FrameShop.productIdsFromSelection([]), []);
});

test('checkout labels and totals come from the injected price map', () => {
  const byId = Object.fromEntries(FrameShop.PARTS.map(part => [part.id, part]));
  assert.equal(byId[8634].price, undefined);
  assert.equal(byId[8635].price, undefined);
  assert.equal(byId[8636].price, undefined);

  const prices = {
    currency: 'GBP',
    products: {
      '8634': { price: '50.00', name: 'BB yoke', available: true },
      '8635': { price: '36.50', name: 'SS yoke', available: true },
      '8636': { price: '64.00', name: 'Dropouts', available: true },
    },
  };
  assert.equal(FrameShop.partLabel(byId[8634], prices), 'BB yoke £50');
  assert.equal(FrameShop.partLabel(byId[8635], prices), 'SS yoke £36.50');
  assert.equal(FrameShop.partLabel(byId[8636], prices), 'Dropouts');
  assert.equal(/\d/.test(FrameShop.partLabel(byId[8636], prices)), false);
  assert.equal(FrameShop.selectionTotal([8634, 8635], prices), 86.5);
  assert.equal(FrameShop.selectionSaving([8634, 8635], prices), '');
  assert.equal(FrameShop.selectionLabel([8634, 8635], prices), 'Selected design files £86.50');
  assert.equal(FrameShop.selectionTotal([8634, 8635, 8636], prices), 86.5);
  assert.equal(FrameShop.selectionSaving([8634, 8635, 8636], prices), '');
  assert.equal(FrameShop.selectionLabel([8634, 8635, 8636], prices), 'Selected design files £86.50');
  assert.equal(FrameShop.selectionTotal([8634], prices), 50);
  assert.equal(FrameShop.selectionLabel([8635], prices), 'SS yoke £36.50');
  assert.equal(FrameShop.selectionLabel([8636], prices), 'Choose at least one design file.');

  const rows = FrameShop.pickerRows(null, { prices });
  const rowById = Object.fromEntries(rows.map(row => [row.id, row]));
  assert.equal(rowById[8634].price, 50);
  assert.equal(rowById[8635].price, 36.5);
  assert.equal(rowById[8636].price, null);
  assert.equal(rowById[8636].comingSoon, true);

  const unavailable = {
    products: {
      '8634': { price: '50.00', available: false },
      '8635': { price: '36.50', available: true },
    },
  };
  assert.equal(FrameShop.partLabel(byId[8634], unavailable), 'BB yoke');
  assert.equal(/\d/.test(FrameShop.partLabel(byId[8634], unavailable)), false);
  const blocked = FrameShop.pickerRows([8634, 8635], { prices: unavailable }).find(row => row.id === 8634);
  assert.equal(blocked.price, null);
  assert.equal(blocked.disabled, true);
  assert.equal(blocked.checked, false);
  assert.equal(blocked.comingSoon, false);
  assert.deepEqual(FrameShop.productIdsFromSelection([8634, 8635], unavailable), [8635]);
  assert.equal(FrameShop.selectionLabel([8634], unavailable), 'Choose at least one design file.');
  assert.equal(FrameShop.selectionLabel([8635], unavailable), 'SS yoke £36.50');
  const dropouts = FrameShop.pickerRows(null, { prices: {
    products: { '8636': { price: '64.00', available: false } },
  }}).find(row => row.id === 8636);
  assert.equal(dropouts.comingSoon, true);
  assert.equal(dropouts.disabled, true);
  assert.equal(dropouts.checked, false);
  assert.equal(dropouts.price, null);
  assert.equal(FrameShop.partLabel(byId[8636], unavailable), 'Dropouts');
  assert.equal(/\d/.test(FrameShop.partLabel(byId[8636], unavailable)), false);

  assert.equal(FrameShop.partLabel(byId[8634], null), 'BB yoke');
  assert.equal(/\d/.test(FrameShop.partLabel(byId[8634], null)), false);
  assert.equal(FrameShop.partLabel(byId[8635], null), 'SS yoke');
  assert.equal(FrameShop.selectionLabel([8634, 8635], null), 'Price shown at checkout');
  assert.equal(/\d/.test(FrameShop.selectionLabel([8634, 8635], null)), false);
  assert.equal(FrameShop.selectionTotal([8634, 8635], null), null);
  assert.equal(FrameShop.selectionSaving([8634, 8635], null), '');
  assert.equal(FrameShop.pickerRows(null, { prices: null }).every(row => row.price == null), true);

  const shown = [
    FrameShop.selectionLabel([8634, 8635], prices),
    FrameShop.selectionLabel([8634, 8635, 8636], prices),
    FrameShop.selectionSaving([8634, 8635, 8636], prices),
    FrameShop.partLabel(byId[8634], prices),
    FrameShop.partLabel(byId[8636], prices),
  ];
  for (const label of shown) {
    assert.equal(/128|164|save £|136|£24|three design files/i.test(label), false);
  }
});

test('Frame Designer shop copy keeps dropouts visible and not for sale', () => {
  const html = readFileSync(new URL('../frame-designer.html', import.meta.url), 'utf8');
  const shop = readFileSync(new URL('../frame-shop.js', import.meta.url), 'utf8');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const customer = html + '\n' + readme;
  assert.equal(/£136|−£24|-£24|save when all three|Whole rear end £|Whole rear end is optional|save £36|£128/i.test(customer), false);
  assert.equal(/8637/.test(shop), false);
  assert.match(html, /Coming soon/);
  assert.match(html, /is-unavailable/);
  assert.match(html, /input\.disabled = unavailable/);
  assert.match(readme, /Coming soon/);
  assert.match(readme, /prices are set in WooCommerce/);
  assert.match(readme, /\/api\/prices/);
  assert.equal(/£100/.test(readme), false);
  assert.match(readme, /never includes 8636/);
  assert.match(html, /Printed 316L is enquire only/);
});

test('fetchPrices reads /api/prices and a failure does not invent figures', async () => {
  FrameShop.resetPrices();
  const part = FrameShop.PARTS.find(item => item.id === 8634);
  try {
    assert.equal(FrameShop.selectionLabel([8634, 8635]), 'Price shown at checkout');
    assert.equal(/\d/.test(FrameShop.partLabel(part)), false);
    let seen = '';
    const data = await FrameShop.fetchPrices('https://tools.example/', async (url) => {
      seen = url;
      return {
        ok: true,
        json: async () => ({
          currency: 'GBP',
          products: {
            '8634': { price: '50.00', name: 'BB yoke', available: true },
            '8635': { price: '36.00', name: 'SS yoke', available: true },
          },
        }),
      };
    });
    assert.equal(seen, 'https://tools.example/api/prices');
    assert.equal(data.products['8634'].price, '50.00');
    assert.equal(FrameShop.partLabel(part), 'BB yoke £50');
    assert.equal(FrameShop.selectionLabel([8634, 8635]), 'Selected design files £86');
    const failed = await FrameShop.fetchPrices('https://tools.example/', async () => {
      throw new Error('offline');
    });
    assert.equal(failed, null);
    assert.equal(FrameShop.partLabel(part), 'BB yoke £50');
    FrameShop.resetPrices();
    assert.equal(FrameShop.selectionLabel([8634, 8635]), 'Price shown at checkout');
    assert.equal(/\d/.test(FrameShop.selectionLabel([8634, 8635])), false);
    assert.equal(await FrameShop.fetchPrices(''), null);
  } finally {
    FrameShop.resetPrices();
  }
});

test('design payload is the Phase 2 tools-api body', () => {
  assert.deepEqual(FrameShop.buildDesignPayload({
    customerName: '  Ada Lovelace ',
    customerEmail: ' ada@example.com ',
    params: PARAMS,
    productIds: [8635, 8634],
  }), {
    customerName: 'Ada Lovelace',
    customerEmail: 'ada@example.com',
    params: PARAMS,
    productIds: [8635, 8634],
  });
  assert.equal(FrameShop.buildDesignPayload({
    customerName: 'Ada',
    customerEmail: 'ada@example.com',
    params: PARAMS,
    productIds: [8634],
    designName: '  Night Train ',
  }).designName, 'Night Train');
  assert.equal('designName' in FrameShop.buildDesignPayload({
    customerName: 'Ada',
    customerEmail: 'ada@example.com',
    params: PARAMS,
    productIds: [8634],
    designName: '   ',
  }), false);
  assert.deepEqual(FrameShop.buildDesignPayload({
    customerName: 'Ada',
    customerEmail: 'ada@example.com',
    params: PARAMS,
    productIds: [8636, 8634, 8635, 8636],
  }).productIds, [8634, 8635]);
  assert.throws(
    () => FrameShop.buildDesignPayload({
      customerName: 'Ada',
      customerEmail: 'ada@example.com',
      params: PARAMS,
      productIds: [9999],
    }),
    /at least one design file/,
  );
});

test('design id is read from design_id or designId', () => {
  assert.equal(FrameShop.designIdFromResponse({ design_id: 'abc' }), 'abc');
  assert.equal(FrameShop.designIdFromResponse({ designId: 'def' }), 'def');
  assert.equal(FrameShop.designIdFromResponse({ design_id: 'abc', designId: 'def' }), 'abc');
  assert.equal(FrameShop.designIdFromResponse({}), '');
});

test('checkout redirects only to the store order-pay URL or a local placeholder', () => {
  assert.equal(FrameShop.isOrderPayUrl(
    'https://creaturecycles.co.uk/checkout/order-pay/5150/?pay_for_order=true&key=wc_order_5150',
  ), true);
  assert.equal(FrameShop.isOrderPayUrl(
    'https://www.creaturecycles.co.uk/checkout/order-pay/9/',
  ), true);
  assert.equal(FrameShop.isOrderPayUrl(
    'http://127.0.0.1:3001/checkout/order-pay/9/?key=k',
  ), true);
  assert.equal(FrameShop.isOrderPayUrl(
    'http://localhost:3001/order-confirmation?design=abc&status=pending',
  ), true);
  assert.equal(FrameShop.isOrderPayUrl('https://evil.example/checkout/order-pay/1/'), false);
  assert.equal(FrameShop.isOrderPayUrl('javascript:alert(1)'), false);
  assert.equal(FrameShop.isOrderPayUrl('https://creaturecycles.co.uk/cart/'), false);
});

test('an unchanged save is reused; a geometry change posts again', () => {
  const ids = [8634, 8635];
  const snapshot = FrameShop.selectionSnapshot(PARAMS, [8636, 8634, 8635], 'Ada@Example.com');
  const saved = {
    designId: 'design-1',
    checkoutUrl: 'https://creaturecycles.co.uk/checkout/order-pay/10/?key=k',
    snapshot,
  };
  assert.deepEqual(FrameShop.checkoutPlan({
    saved,
    snapshot: FrameShop.selectionSnapshot(PARAMS, ids, 'ada@example.com'),
    productIds: ids,
  }), {
    action: 'redirect',
    designId: 'design-1',
    checkoutUrl: saved.checkoutUrl,
    productIds: ids,
  });
  const changed = FrameShop.checkoutPlan({
    saved,
    snapshot: FrameShop.selectionSnapshot({ ...PARAMS, reach: 460 }, ids, 'ada@example.com'),
    productIds: ids,
  });
  assert.equal(changed.action, 'post');
  assert.deepEqual(changed.productIds, ids);
  assert.equal(FrameShop.checkoutPlan({ saved: null, snapshot, productIds: [] }).action, 'error');
});

test('session design id must match ?design= when the URL carries one', () => {
  const storage = new Map();
  const sessionStorage = {
    getItem: key => (storage.has(key) ? storage.get(key) : null),
    setItem: (key, value) => storage.set(key, value),
  };
  FrameShop.writeSession(sessionStorage, { designId: 'design-1', checkoutUrl: 'https://creaturecycles.co.uk/checkout/order-pay/1/' });
  assert.equal(FrameShop.readSession(sessionStorage, null).designId, 'design-1');
  assert.equal(FrameShop.readSession(sessionStorage, 'design-1').designId, 'design-1');
  assert.equal(FrameShop.readSession(sessionStorage, 'other'), null);
  assert.equal(storage.get(FrameShop.SESSION_KEY).includes('design-1'), true);
});

test('resume hydrate keeps the order and never selects dropouts', () => {
  const url = new URL(FrameShop.hydrateUrl(
    'https://creature-tools-api-production.up.railway.app/',
    'design-1',
    'resume-token',
  ));
  assert.equal(
    url.origin + url.pathname,
    'https://creature-tools-api-production.up.railway.app/api/designs/design-1',
  );
  assert.equal(url.searchParams.get('resume'), 'resume-token');

  const session = FrameShop.sessionFromHydrate({
    designId: 'design-1',
    params: PARAMS,
    productIds: [8636, 8634, 8635, 8636],
    customerName: 'Ada Lovelace',
    customerEmail: 'Ada@Example.com',
    checkoutUrl: 'https://creaturecycles.co.uk/checkout/order-pay/10/?key=k',
  });
  assert.deepEqual(session.productIds, [8634, 8635]);
  assert.equal(session.designId, 'design-1');
  const plan = FrameShop.checkoutPlan({
    saved: session,
    snapshot: FrameShop.selectionSnapshot(PARAMS, [8634, 8635], 'ada@example.com'),
    productIds: [8634, 8635],
  });
  assert.equal(plan.action, 'redirect');
  assert.equal(plan.checkoutUrl, session.checkoutUrl);

  const changed = FrameShop.checkoutPlan({
    saved: session,
    snapshot: FrameShop.selectionSnapshot({ ...PARAMS, reach: 460 }, [8634, 8635], 'ada@example.com'),
    productIds: [8634, 8635],
  });
  assert.equal(changed.action, 'post');
});

test('fetchHydratedDesign requires a matching design id', async () => {
  const seen = [];
  const data = await FrameShop.fetchHydratedDesign(
    'https://creature-tools-api-production.up.railway.app',
    'design-1',
    'tok',
    async (url, opts) => {
      seen.push({ url, opts });
      return {
        ok: true,
        status: 200,
        json: async () => ({
          designId: 'design-1',
          params: PARAMS,
          productIds: [8634],
          customerName: 'Ada',
          customerEmail: 'ada@example.com',
          checkoutUrl: 'https://creaturecycles.co.uk/checkout/order-pay/1/',
        }),
      };
    },
  );
  assert.equal(data.designId, 'design-1');
  assert.equal(seen[0].opts.method, 'GET');
  assert.equal(new URL(seen[0].url).searchParams.get('resume'), 'tok');

  await assert.rejects(
    () => FrameShop.fetchHydratedDesign('https://example.test', 'design-1', 'tok', async () => ({
      ok: false,
      status: 404,
      json: async () => ({ error: 'Design not found.' }),
    })),
    /not valid/,
  );
  await assert.rejects(
    () => FrameShop.fetchHydratedDesign('https://example.test', 'design-1', 'tok', async () => ({
      ok: true,
      status: 200,
      json: async () => ({ designId: 'other', params: {} }),
    })),
    /not valid/,
  );
});

test('Save design keeps its label, downloads JSON, and hydrates only with resume', () => {
  const html = readFileSync(new URL('../frame-designer.html', import.meta.url), 'utf8');
  assert.match(html, /id="shop-save-btn" onclick="saveDesignFromModal\(\)">Save design</);
  assert.match(html, /id="shop-continue" onclick="continueToShop\(\)" disabled aria-disabled="true">Continue to shop</);
  assert.equal(/id="shop-save"[\s>]/.test(html), false);
  assert.equal((html.match(/id="shop-save-btn"/g) || []).length, 1);
  assert.equal((html.match(/id="shop-save-hint"/g) || []).length, 1);
  assert.match(html, /src="frame-shop\.js\?v=20261207b"/);
  assert.match(html, /id="shop-total">Price shown at checkout</);
  assert.match(html, /FrameShop\.fetchPrices\(toolsApiBase\(\)\)/);
  assert.match(html, /loadShopPrices\(\)/);
  const shopParts = html.slice(html.indexOf('id="shop-parts"'), html.indexOf('id="shop-print-note"'));
  assert.equal(/£\d/.test(shopParts), false);
  assert.match(html, /id="shop-lead-time" hidden>Design files are delivered within 5 working days of payment\.</);
  const leadAt = html.indexOf('id="shop-lead-time"');
  const continueAt = html.indexOf('id="shop-continue"');
  assert.ok(leadAt > 0 && continueAt > leadAt);
  assert.equal(FrameShop.FD_LEAD_TIME, '5 working days');
  assert.equal(
    FrameShop.designFileDeliverySentence(),
    'Design files are delivered within 5 working days of payment.',
  );
  const leadEl = { textContent: '' };
  FrameShop.paintShopLeadTime({
    getElementById(id) {
      return id === 'shop-lead-time' ? leadEl : null;
    },
  });
  assert.equal(leadEl.textContent, 'Design files are delivered within 5 working days of payment.');
  assert.equal(/src="frame-shop\.js"/.test(html), false);
  const saveFn = html.slice(
    html.indexOf('async function saveDesignFromModal'),
    html.indexOf('async function continueToShop'),
  );
  assert.match(saveFn, /downloadDesignJson\(\)/);
  assert.match(html, /if\(urlId && resume\)/);
  assert.match(html, /FrameShop\.fetchHydratedDesign\(toolsApiBase\(\), urlId, resume\)/);
  assert.match(html, /Coming soon/);
  const renderFn = html.slice(html.indexOf('function renderShopParts'), html.indexOf('function onShopPartChange'));
  assert.equal(/8637/.test(renderFn), false);
  assert.match(renderFn, /FrameShop\.pickerRows\(/);
  assert.match(renderFn, /input\.checked = row\.checked/);
  assert.match(renderFn, /input\.disabled = unavailable/);
  const openFn = html.slice(html.indexOf('function openShop'), html.indexOf('function closeShop'));
  assert.match(openFn, /renderShopParts\(\)/);
  const parts = html.slice(html.indexOf('id="shop-parts"'), html.indexOf('id="shop-total"'));
  assert.match(parts, /data-product-id="8634"[^>]*checked/);
  assert.match(parts, /data-product-id="8635"[^>]*checked/);
  assert.match(parts, /data-product-id="8636"[^>]*disabled/);
  assert.match(parts, /Coming soon/);
  assert.equal(/data-product-id="8636"[^>]*checked/.test(parts), false);
});

test('amend mode locks the paid parts and saves geometry without checkout', async () => {
  const html = readFileSync(new URL('../frame-designer.html', import.meta.url), 'utf8');
  assert.equal(FrameShop.CHANGE_CLOSED_MESSAGE, 'The change window has closed. Reply to your confirmation email and we\'ll help.');
  assert.match(html, /The change window has closed\. Reply to your confirmation email and we'll help\./);
  assert.match(html, /id="change-closed-page"/);
  assert.match(html, /id="shop-parts-lock"/);
  assert.match(html, /save\.textContent = 'Save changes'/);
  assert.match(html, /fetchChangeDesign\(toolsApiBase\(\), urlId, change\)/);
  assert.match(html, /if\(shopAmend\)\{\s*await saveChangesFromModal\(\)/);
  assert.match(html, /if\(shopAmend\) return;/);
  const locked = FrameShop.pickerRows([8634, 8635], { lockParts: true });
  const byId = Object.fromEntries(locked.map(row => [row.id, row]));
  assert.equal(byId[8634].checked, true);
  assert.equal(byId[8634].disabled, true);
  assert.equal(byId[8634].comingSoon, false);
  assert.equal(byId[8635].checked, true);
  assert.equal(byId[8635].disabled, true);
  assert.equal(byId[8636].checked, false);
  assert.equal(byId[8636].disabled, true);
  assert.equal(byId[8636].comingSoon, true);
  assert.match(FrameShop.PARTS_LOCK_NOTE, /paid for/);

  const url = new URL(FrameShop.changeUrl('https://creature-tools-api-production.up.railway.app/', 'design-1', 'change-token'));
  assert.equal(url.pathname, '/api/designs/design-1');
  assert.equal(url.searchParams.get('change'), 'change-token');
  assert.equal(url.searchParams.get('resume'), null);

  const session = FrameShop.sessionFromChange({
    mode: 'amend',
    designId: 'design-1',
    params: PARAMS,
    productIds: [8636, 8634],
    customerName: 'Ada',
    customerEmail: 'ada@example.com',
    checkoutUrl: 'https://creaturecycles.co.uk/checkout/order-pay/10/',
    revision: 0,
  });
  assert.equal(session.mode, 'amend');
  assert.equal(session.checkoutUrl, '');
  assert.deepEqual(session.lockedProductIds, [8634]);

  const rejected = FrameShop.revisionPlan({
    lockedIds: [8634],
    productIds: [8634, 8635],
    params: { ...PARAMS, reach: 460 },
    savedParams: PARAMS,
  });
  assert.equal(rejected.action, 'error');
  const same = FrameShop.revisionPlan({
    lockedIds: [8634, 8635],
    productIds: [8635, 8634],
    params: PARAMS,
    savedParams: PARAMS,
  });
  assert.equal(same.action, 'unchanged');
  const post = FrameShop.revisionPlan({
    lockedIds: [8634, 8635],
    productIds: [8634, 8635],
    params: { ...PARAMS, reach: 460 },
    savedParams: PARAMS,
  });
  assert.equal(post.action, 'post');
  assert.deepEqual(post.productIds, [8634, 8635]);

  const paused = {
    currency: 'GBP',
    products: {
      '8634': { available: false },
      '8635': { price: '36.00', name: 'SS yoke', available: true },
    },
  };
  FrameShop.applyPrices(paused);
  try {
    const pausedRows = FrameShop.pickerRows([8634, 8635], { lockParts: true, prices: paused });
    const pausedById = Object.fromEntries(pausedRows.map(row => [row.id, row]));
    assert.equal(pausedById[8634].checked, true);
    assert.equal(pausedById[8634].disabled, true);
    assert.equal(pausedById[8634].comingSoon, false);
    assert.equal(pausedById[8634].price, null);
    assert.equal(pausedById[8635].checked, true);
    assert.equal(pausedById[8635].disabled, true);
    assert.equal(pausedById[8636].comingSoon, true);
    assert.equal(pausedById[8636].checked, false);
    const bb = FrameShop.PARTS.find(part => part.id === 8634);
    assert.equal(FrameShop.partLabel(bb, paused), 'BB yoke');
    assert.equal(/\d/.test(FrameShop.partLabel(bb, paused)), false);
    const kept = FrameShop.revisionPlan({
      lockedIds: [8634, 8635],
      productIds: FrameShop.productIdsFromSelection([8634, 8635], paused, { keepBlocked: true }),
      params: { ...PARAMS, reach: 460 },
      savedParams: PARAMS,
    });
    assert.equal(kept.action, 'post');
    assert.deepEqual(kept.productIds, [8634, 8635]);
    const paidOffSale = {
      currency: 'GBP',
      products: {
        '8634': { price: '50.00', available: false },
        '8635': { price: '36.00', available: true },
      },
    };
    assert.equal(
      FrameShop.selectionLabel([8634, 8635], paidOffSale, { keepBlocked: true }),
      'Selected design files £86',
    );
    assert.equal(FrameShop.selectionTotal([8634, 8635], paidOffSale, { keepBlocked: true }), 86);
    assert.equal(FrameShop.selectionLabel([8634, 8635], paidOffSale), 'SS yoke £36');
    assert.notEqual(kept.message, 'Those parts can\'t be changed on this order.');
    const dropped = FrameShop.revisionPlan({
      lockedIds: [8634, 8635],
      productIds: [8635],
      params: { ...PARAMS, reach: 460 },
      savedParams: PARAMS,
    });
    assert.equal(dropped.action, 'error');
    assert.equal(dropped.message, 'Those parts can\'t be changed on this order.');
    const added = FrameShop.revisionPlan({
      lockedIds: [8634],
      productIds: [8634, 8635],
      params: { ...PARAMS, reach: 460 },
      savedParams: PARAMS,
    });
    assert.equal(added.action, 'error');
    const fresh = FrameShop.pickerRows([8634, 8635], { prices: paused });
    const freshById = Object.fromEntries(fresh.map(row => [row.id, row]));
    assert.equal(freshById[8634].checked, false);
    assert.equal(freshById[8634].disabled, true);
    assert.equal(freshById[8634].price, null);
    assert.deepEqual(FrameShop.productIdsFromSelection([8634, 8635], paused), [8635]);
  } finally {
    FrameShop.resetPrices();
  }
  assert.match(html, /keepBlocked: true/);
  assert.match(html, /shopAmend \? \{ keepBlocked: true \}/);

  let seen;
  const saved = await FrameShop.postRevision(
    'https://creature-tools-api-production.up.railway.app',
    'design-1',
    { change: 'change-token', params: PARAMS, productIds: [8634, 8635], checkoutUrl: 'https://nope.example' },
    async (target, opts) => {
      seen = { target, opts };
      return { ok: true, status: 200, json: async () => ({ ok: true, revision: 1, designId: 'design-1' }) };
    },
  );
  assert.equal(saved.revision, 1);
  assert.equal(seen.target, 'https://creature-tools-api-production.up.railway.app/api/designs/design-1/revision');
  assert.deepEqual(JSON.parse(seen.opts.body), {
    change: 'change-token',
    params: PARAMS,
    productIds: [8634, 8635],
  });
  await assert.rejects(
    () => FrameShop.fetchChangeDesign('https://example.test', 'design-1', 'tok', async () => ({
      ok: false,
      status: 410,
      json: async () => ({ error: 'closed', message: FrameShop.CHANGE_CLOSED_MESSAGE }),
    })),
    (err) => err.closed === true && err.message === FrameShop.CHANGE_CLOSED_MESSAGE,
  );
});

test('POST /api/designs uses the configured origin and surfaces API errors', async () => {
  assert.equal(
    FrameShop.apiUrl('https://creature-tools-api-production.up.railway.app/'),
    'https://creature-tools-api-production.up.railway.app/api/designs',
  );
  assert.throws(() => FrameShop.apiUrl(''), /not configured/);

  let seen;
  const ok = await FrameShop.postDesign(
    'https://creature-tools-api-production.up.railway.app',
    { productIds: [8634] },
    async (url, opts) => {
      seen = { url, opts };
      return {
        ok: true,
        status: 200,
        json: async () => ({ designId: 'design-9', checkoutUrl: 'https://creaturecycles.co.uk/checkout/order-pay/9/' }),
      };
    },
  );
  assert.equal(seen.url, 'https://creature-tools-api-production.up.railway.app/api/designs');
  assert.equal(seen.opts.method, 'POST');
  assert.deepEqual(JSON.parse(seen.opts.body), { productIds: [8634] });
  assert.equal(ok.designId, 'design-9');

  await assert.rejects(
    () => FrameShop.postDesign('https://example.test', {}, async () => ({
      ok: false,
      status: 400,
      json: async () => ({ error: 'Product 1 is not available.' }),
    })),
    /Product 1 is not available/,
  );

  await assert.rejects(
    () => FrameShop.postDesign('https://example.test', {}, async () => { throw new Error('offline'); }),
    /Could not reach the tools API/,
  );
});

// ── Shop link toggle ─────────────────────────────────────────────────────────

const SAVE_INPUT = {
  customerName: ' Ada ',
  customerEmail: 'ada@example.com',
  params: PARAMS,
  designName: 'Night Train',
};
const ORDER_PAY = 'https://creaturecycles.co.uk/checkout/order-pay/12/?key=k';
const OFF_SAVED = 'Design saved. A link to edit it later has been emailed to you.';

test('the shop link is off unless the flag is the boolean true', () => {
  assert.equal(FrameShop.shopLinkEnabled(), false);
  assert.equal(FrameShop.shopLinkEnabled({}), false);
  assert.equal(FrameShop.shopLinkEnabled(null), false);
  for (const value of [false, 'true', 1, '1', 'yes']) {
    assert.equal(FrameShop.shopLinkEnabled({ CREATURE_SHOP_LINK_ENABLED: value }), false, String(value));
  }
  assert.equal(FrameShop.shopLinkEnabled({ CREATURE_SHOP_LINK_ENABLED: true }), true);
  globalThis.CREATURE_SHOP_LINK_ENABLED = true;
  try {
    assert.equal(FrameShop.shopLinkEnabled(), true);
  } finally {
    delete globalThis.CREATURE_SHOP_LINK_ENABLED;
  }
  const config = readFileSync(new URL('../config.js', import.meta.url), 'utf8');
  assert.match(config, /^window\.CREATURE_SHOP_LINK_ENABLED = false;$/m);
});

test('the parked payload has no productIds; the linked one still needs a part', () => {
  const parked = FrameShop.buildDesignPayload({ ...SAVE_INPUT, productIds: [] }, { shopLink: false });
  assert.deepEqual(parked, {
    customerName: 'Ada',
    customerEmail: 'ada@example.com',
    params: PARAMS,
    designName: 'Night Train',
    shopLink: false,
  });
  const ticked = FrameShop.buildDesignPayload({ ...SAVE_INPUT, productIds: [8634] }, { shopLink: false });
  assert.equal('productIds' in ticked, false);
  assert.throws(
    () => FrameShop.buildDesignPayload({ ...SAVE_INPUT, productIds: [] }),
    /Choose at least one design file\./,
  );
  assert.throws(
    () => FrameShop.buildDesignPayload({ ...SAVE_INPUT, productIds: [] }, { shopLink: true }),
    /Choose at least one design file\./,
  );
  assert.deepEqual(FrameShop.buildDesignPayload({ ...SAVE_INPUT, productIds: [8634] }).productIds, [8634]);
  for (const options of [undefined, { shopLink: true }]) {
    const linked = FrameShop.buildDesignPayload({ ...SAVE_INPUT, productIds: [8634] }, options);
    assert.equal('shopLink' in linked, false);
  }
});

test('save responses: parked accepts no link; linked still rejects a bad one', () => {
  const parked = { designId: 'd1', checkoutUrl: null, shopLink: false };
  assert.deepEqual(FrameShop.saveOutcome(parked, false), { designId: 'd1', checkoutUrl: '', message: OFF_SAVED });
  assert.equal(FrameShop.saveOutcome({ designId: 'd1', checkoutUrl: ORDER_PAY }, false).checkoutUrl, '');
  for (const data of [parked, { designId: 'd1' }, { designId: 'd1', checkoutUrl: ORDER_PAY, shopLink: false }]) {
    assert.deepEqual(FrameShop.saveOutcome(data, true), {
      designId: 'd1',
      checkoutUrl: '',
      message: 'Design saved. Shop ordering is paused.',
    });
  }
  assert.equal(FrameShop.saveOutcome({ designId: 'd1', checkoutUrl: ORDER_PAY }, true).checkoutUrl, ORDER_PAY);
  assert.throws(
    () => FrameShop.saveOutcome({ designId: 'd1', checkoutUrl: 'https://evil.example/' }, true),
    /checkout link/,
  );
  assert.throws(() => FrameShop.saveOutcome({}, false), /design id/);
});

test('parked reuse is keyed on geometry and email only', () => {
  const saved = {
    designId: 'd1',
    checkoutUrl: ORDER_PAY,
    snapshot: FrameShop.selectionSnapshot(PARAMS, [8634], 'Ada@Example.com'),
  };
  const plan = (extra) => FrameShop.savedDesignPlan({
    saved, params: PARAMS, email: 'ada@example.com', ...extra,
  }).action;
  assert.equal(plan(), 'reuse');
  assert.equal(plan({ params: { ...PARAMS, reach: 460 } }), 'post');
  assert.equal(plan({ email: 'other@example.com' }), 'post');
  assert.equal(plan({ saved: null }), 'post');
  assert.equal(plan({ saved: { designId: 'd1', snapshot: 'not json' } }), 'post');
});

// The page's own shop functions, run against stand-in elements.
function shopPage({ flag, response, session }) {
  const html = readFileSync(new URL('../frame-designer.html', import.meta.url), 'utf8');
  const source = html.slice(html.indexOf('let shopAmend = false;'), html.indexOf('function exportJSON()'));
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) {
      const classes = new Set();
      const attributes = {};
      elements.set(id, {
        value: '',
        textContent: '',
        hidden: false,
        disabled: false,
        title: '',
        attributes,
        classList: {
          add: (name) => classes.add(name),
          remove: (name) => classes.delete(name),
          contains: (name) => classes.has(name),
          toggle: (name, on) => (on ? classes.add(name) : classes.delete(name)),
        },
        setAttribute: (name, value) => { attributes[name] = value; },
        removeAttribute: (name) => { delete attributes[name]; },
        focus: () => {},
      });
    }
    return elements.get(id);
  };
  const store = new Map();
  if (session) store.set(FrameShop.SESSION_KEY, JSON.stringify(session));
  const log = { fetches: [], navigations: [], downloads: [], pickerReads: 0 };
  const shop = {
    ...FrameShop,
    shopLinkEnabled: () => FrameShop.shopLinkEnabled({ CREATURE_SHOP_LINK_ENABLED: flag }),
    postDesign: (base, payload) => FrameShop.postDesign(base, payload, async (url, opts) => {
      log.fetches.push({ url, body: JSON.parse(opts.body) });
      return { ok: true, status: 200, json: async () => response };
    }),
    fetchPrices: async (base) => {
      log.fetches.push({ url: base + '/api/prices' });
      return null;
    },
  };
  const deps = {
    window: { FrameShop: shop },
    FrameShop: shop,
    document: {
      getElementById: element,
      // One ticked part, the BB yoke.
      querySelectorAll: (selector) => {
        if (selector !== '#shop-parts input:checked') return [];
        log.pickerReads += 1;
        return [{ dataset: { productId: '8634' } }];
      },
    },
    location: {
      href: 'https://creaturecycles.co.uk/apps/frame-designer.html',
      assign: (url) => log.navigations.push(url),
    },
    history: { replaceState: () => {} },
    sessionStorage: {
      getItem: (key) => store.get(key) || null,
      setItem: (key, value) => store.set(key, value),
    },
    shopToolsReady: () => true,
    toolsApiBase: () => 'https://api.example',
    exportParams: () => ({ ...PARAMS }),
    exportFilename: () => 'frame.json',
    triggerDownload: (...args) => log.downloads.push(args),
    redraw: () => {},
    setParams: () => {},
  };
  const factory = new Function(...Object.keys(deps), `
    let shopBusy = false;
    ${source}
    renderShopParts = () => true;
    return {
      applyShopPause, applyAmendChrome, openShop, continueToShop,
      saveDesignFromModal, downloadDesignJson, loadShopPrices,
    };
  `);
  const page = factory(...Object.values(deps));
  element('shop-customer-name').value = 'Ada';
  element('shop-customer-email').value = 'ada@example.com';
  return {
    page,
    element,
    log,
    session: () => JSON.parse(store.get(FrameShop.SESSION_KEY) || 'null'),
  };
}

test('parked page: greys ordering, saves without parts, and never navigates', async () => {
  const { page, element, log, session } = shopPage({
    flag: false,
    response: { designId: 'd1', checkoutUrl: null, shopLink: false },
  });
  page.applyShopPause();
  for (const id of ['shop-panel-continue', 'shop-continue']) {
    assert.equal(element(id).disabled, true, id);
    assert.equal(element(id).attributes['aria-disabled'], 'true', id);
  }
  assert.equal(element('shop-panel-continue').classList.contains('is-paused'), true);
  assert.equal(element('shop-panel-continue').title, 'Shop ordering is paused');
  assert.equal(element('shop-paused-note').hidden, false);
  assert.equal(element('shop-paused-panel-note').hidden, false);
  assert.equal(element('shop-parts-block').hidden, true);
  assert.equal(element('shop-lead-time').hidden, true);
  assert.equal(element('shop-save-btn').disabled, false);
  assert.equal(element('shop-download').disabled, false);
  assert.match(element('shop-intro').textContent, /^Save this frame to get a link to edit it later\./);

  page.loadShopPrices();
  page.openShop('checkout');
  await page.continueToShop();
  assert.equal(log.fetches.length, 0);

  await page.saveDesignFromModal();
  assert.equal(log.fetches.length, 1);
  assert.equal('productIds' in log.fetches[0].body, false);
  assert.equal(log.fetches[0].body.shopLink, false);
  assert.equal(log.pickerReads, 0);
  assert.equal(element('shop-status').textContent, OFF_SAVED + ' JSON downloaded.');
  assert.equal(element('shop-status').classList.contains('is-error'), false);
  assert.equal(session().checkoutUrl, '');
  assert.equal(element('shop-continue').disabled, true, 'stays disabled after the busy state');
  assert.equal(element('shop-save-btn').disabled, false);

  await page.saveDesignFromModal();
  assert.equal(log.fetches.length, 1, 'an unchanged design is not posted twice');
  assert.equal(element('shop-status').textContent, 'Design d1 is already saved. JSON downloaded.');
  assert.deepEqual(log.navigations, []);
});

test('parked page ignores a stored checkout link', async () => {
  const { page, log } = shopPage({
    flag: false,
    session: {
      designId: 'old',
      checkoutUrl: ORDER_PAY,
      customerEmail: 'ada@example.com',
      snapshot: FrameShop.selectionSnapshot(PARAMS, [8634], 'ada@example.com'),
    },
  });
  page.openShop('checkout');
  await page.continueToShop();
  await page.saveDesignFromModal();
  assert.deepEqual(log.navigations, []);
  assert.equal(log.fetches.length, 0);
});

test('linked page with a parked server shows the paused message and stays put', async () => {
  const { page, element, log, session } = shopPage({
    flag: true,
    response: { designId: 'd2', checkoutUrl: null, shopLink: false },
  });
  page.applyShopPause();
  assert.equal(element('shop-continue').disabled, false);
  assert.equal(element('shop-paused-note').hidden, true);
  assert.equal(element('shop-parts-block').hidden, false);
  assert.match(element('shop-intro').textContent, /^Save this frame, then continue to checkout/);
  await page.continueToShop();
  assert.deepEqual(log.fetches[0].body.productIds, [8634]);
  assert.equal('shopLink' in log.fetches[0].body, false);
  assert.equal(element('shop-status').textContent, 'Design saved. Shop ordering is paused.');
  assert.equal(element('shop-status').classList.contains('is-error'), false);
  assert.equal(session().checkoutUrl, '');
  assert.deepEqual(log.navigations, []);
});

test('linked page restores what the markup parks', () => {
  const { page, element } = shopPage({ flag: true });
  for (const id of ['shop-panel-continue', 'shop-continue']) {
    element(id).disabled = true;
    element(id).attributes['aria-disabled'] = 'true';
  }
  element('shop-panel-continue').classList.add('is-paused');
  element('shop-panel-continue').title = 'Shop ordering is paused';
  element('shop-parts-block').hidden = true;
  element('shop-lead-time').hidden = true;
  page.applyShopPause();
  for (const id of ['shop-panel-continue', 'shop-continue']) {
    assert.equal(element(id).disabled, false, id);
    assert.equal('aria-disabled' in element(id).attributes, false, id);
  }
  assert.equal(element('shop-panel-continue').classList.contains('is-paused'), false);
  assert.equal(element('shop-panel-continue').title, '');
  assert.equal(element('shop-parts-block').hidden, false);
  assert.equal(element('shop-lead-time').hidden, false);
});

test('the static markup is already parked before any script runs', () => {
  const html = readFileSync(new URL('../frame-designer.html', import.meta.url), 'utf8');
  assert.match(html, /<p id="shop-intro">Save this frame to get a link to edit it later\. Saving also downloads JSON on this computer\. A link to edit it later is emailed to you\.<\/p>/);
  assert.match(html, /<button [^>]*id="shop-continue"[^>]* disabled aria-disabled="true">/);
  assert.match(html, /<button id="shop-panel-continue" class="[^"]*\bis-paused\b[^"]*"[^>]* title="Shop ordering is paused" disabled aria-disabled="true">/);
  assert.match(html, /<div id="shop-parts-block" hidden>/);
  assert.match(html, /<p id="shop-lead-time" hidden>/);
  assert.match(html, /id="shop-customer-name"[^>]*placeholder="your name"/);
  assert.equal(html.includes('name for the order'), false);
});

test('linked page still follows an order-pay link', async () => {
  const { page, log } = shopPage({ flag: true, response: { designId: 'd3', checkoutUrl: ORDER_PAY } });
  await page.continueToShop();
  assert.deepEqual(log.navigations, [ORDER_PAY]);
});

test('amend mode undoes the pause', () => {
  const { page, element } = shopPage({ flag: false });
  page.applyShopPause();
  page.applyAmendChrome();
  assert.equal(element('shop-continue').disabled, false);
  assert.equal(element('shop-continue').hidden, true);
  assert.equal(element('shop-panel-continue').disabled, false);
  assert.equal(element('shop-panel-continue').classList.contains('is-paused'), false);
  assert.equal(element('shop-paused-note').hidden, true);
  assert.equal(element('shop-paused-panel-note').hidden, true);
  assert.equal(element('shop-parts-block').hidden, false);
  assert.equal(element('shop-lead-time').hidden, false);
  assert.match(element('shop-intro').textContent, /^Update the geometry on this paid order\./);
});

test('Download JSON needs no network', () => {
  const { page, log } = shopPage({ flag: false });
  const original = globalThis.fetch;
  globalThis.fetch = () => { throw new Error('network used'); };
  try {
    page.downloadDesignJson();
  } finally {
    globalThis.fetch = original;
  }
  assert.equal(log.downloads.length, 1);
  assert.equal(log.fetches.length, 0);
});

test('the page carries the paused markup and the new script version', () => {
  const html = readFileSync(new URL('../frame-designer.html', import.meta.url), 'utf8');
  assert.match(html, /id="shop-paused-note" hidden>Shop ordering is paused\.</);
  assert.match(html, /id="shop-paused-panel-note" hidden>Shop ordering is paused\.</);
  assert.match(html, /id="shop-parts-block"/);
  assert.match(html, /src="config\.js\?v=20261207a"/);
  assert.match(html, /src="frame-shop\.js\?v=20261207b"/);
  assert.match(html, /try \{ applyShopPause\(\); \}/);
});
