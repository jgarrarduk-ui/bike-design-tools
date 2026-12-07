// Public origin of the Creature Cycles tools-api. Not a secret.
// Frame Designer reads this when saving a design, loading prices, or continuing to checkout.
// No trailing slash.
window.CREATURE_TOOLS_API_BASE = 'https://creature-tools-api-production.up.railway.app';

// Shop ordering from Frame Designer is parked. Set this to true (a boolean, not
// a string) to restore ordering. tools-api must also have SHOP_LINK_ENABLED=1.
window.CREATURE_SHOP_LINK_ENABLED = false;
