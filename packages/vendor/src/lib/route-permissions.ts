/**
 * The permission a vendor panel page needs (`resource:read`), used to hide
 * menu entries the member's role doesn't allow. The API refuses on its own;
 * this only keeps the menus honest. Pages not listed are open to every member.
 */
const ROUTE_PERMISSION: Record<string, string> = {
  "/orders": "order:read",
  "/products": "product:read",
  "/categories": "category:read",
  "/inventory": "inventory:read",
  "/customers": "customer:read",
  "/promotions": "promotion:read",
  "/campaigns": "campaign:read",
  "/price-lists": "price_list:read",
  "/sales": "sale:read",
  "/payouts": "payout:read",
  "/settings/store": "seller:read",
  "/settings/users": "seller_member:read",
  "/settings/locations": "location:read",
  "/settings/brands": "brand:read",
  "/settings/navigation": "storefront_navigation:read",
  "/settings/pages": "storefront_page:read",
  "/settings/integrations": "integration:read",
  "/settings/refill-reminders": "refill_reminder:read",
  "/settings/search": "search:read",
};

export const routePermission = (to: string): string | undefined => ROUTE_PERMISSION[to];

/** True while access is still loading, so menus don't flicker empty. */
export const isRouteAllowed = (
  to: string,
  access: { permissions: string[] } | undefined
): boolean => {
  const needed = ROUTE_PERMISSION[to];
  return !needed || !access || access.permissions.includes(needed);
};
