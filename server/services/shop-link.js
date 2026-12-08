'use strict';

/**
 * The Frame Designer to WooCommerce shop link. Off (parked) unless
 * SHOP_LINK_ENABLED is 1, true, yes, or on. Read on every call.
 */

const ON_VALUES = new Set(['1', 'true', 'yes', 'on']);

function isShopLinkEnabled() {
  return ON_VALUES.has(String(process.env.SHOP_LINK_ENABLED || '').trim().toLowerCase());
}

module.exports = { isShopLinkEnabled };
