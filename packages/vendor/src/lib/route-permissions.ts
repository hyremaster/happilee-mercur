/**
 * Which permission each vendor panel page needs, so menus hide what a role
 * doesn't allow and a page opened by URL shows "no access" instead of
 * failing. The API refuses on its own; this only keeps the panel honest.
 * Pages not covered are open to every member of the store.
 */

type PathRule = [RegExp, string];

/** First match wins, so create/edit pages go before the list they belong to. */
const PATH_RULES: PathRule[] = [
  // Orders
  [/^\/orders(\/|$)/, "order:read"],
  [/^\/draft-orders(\/|$)/, "order:read"],
  [/^\/reservations(\/|$)/, "inventory:read"],

  // Products
  [/^\/products\/create(\/|$)/, "product:create"],
  [/^\/products\/(bulk-edit|attributes|fix)(\/|$)/, "product:update"],
  [/^\/products\/[^/]+\/.+/, "product:update"],
  [/^\/products(\/|$)/, "product:read"],
  [/^\/categories\/create(\/|$)/, "category:create"],
  [/^\/categories\/organize(\/|$)/, "category:update"],
  [/^\/categories\/[^/]+\/.+/, "category:update"],
  [/^\/categories(\/|$)/, "category:read"],
  [/^\/inventory\/create(\/|$)/, "inventory:create"],
  [/^\/inventory\/[^/]+\/.+/, "inventory:update"],
  [/^\/inventory(\/|$)/, "inventory:read"],

  // Customers
  [/^\/customers(\/|$)/, "customer:read"],

  // Marketing
  [/^\/promotions\/create(\/|$)/, "promotion:create"],
  [/^\/promotions\/[^/]+\/.+/, "promotion:update"],
  [/^\/promotions(\/|$)/, "promotion:read"],
  [/^\/campaigns\/create(\/|$)/, "campaign:create"],
  [/^\/campaigns\/[^/]+\/.+/, "campaign:update"],
  [/^\/campaigns(\/|$)/, "campaign:read"],
  [/^\/price-lists\/create(\/|$)/, "sale:create"],
  [/^\/price-lists\/[^/]+\/.+/, "sale:update"],
  [/^\/price-lists(\/|$)/, "sale:read"],
  [/^\/payouts(\/|$)/, "payout:read"],

  // Settings
  [/^\/settings\/store\/.+/, "seller:update"],
  [/^\/settings\/store(\/|$)/, "seller:read"],
  [/^\/settings\/users\/roles(\/|$)/, "seller_member:read"],
  [/^\/settings\/users\/invite(\/|$)/, "seller_member:create"],
  [/^\/settings\/users\/[^/]+\/access(\/|$)/, "seller_member:update"],
  [/^\/settings\/users(\/|$)/, "seller_member:read"],
  [/^\/settings\/product-(types|tags)\/create(\/|$)/, "product:update"],
  [/^\/settings\/product-(types|tags)\/[^/]+\/.+/, "product:update"],
  [/^\/settings\/locations\/create(\/|$)/, "location:create"],
  [/^\/settings\/locations\/[^/]+\/.+/, "location:update"],
  [/^\/settings\/locations(\/|$)/, "location:read"],
  [/^\/settings\/shipping-profiles\/create(\/|$)/, "shipping:create"],
  [/^\/settings\/shipping-profiles(\/|$)/, "shipping:read"],
  [/^\/settings\/brands\/.+/, "brand:update"],
  [/^\/settings\/brands(\/|$)/, "brand:read"],
  [/^\/settings\/navigation\/.+/, "storefront_navigation:update"],
  [/^\/settings\/navigation(\/|$)/, "storefront_navigation:read"],
  [/^\/settings\/pages\/.+/, "storefront_page:update"],
  [/^\/settings\/pages(\/|$)/, "storefront_page:read"],
  [/^\/settings\/integrations\/.+/, "integration:update"],
  [/^\/settings\/integrations(\/|$)/, "integration:read"],
  [/^\/settings\/refill-reminders(\/|$)/, "refill_reminder:read"],
  [/^\/settings\/search(\/|$)/, "search:read"],
];

/** The permission a page path needs, if any. */
export const routePermission = (pathname: string): string | undefined =>
  PATH_RULES.find(([pattern]) => pattern.test(pathname))?.[1];

/** True while access is still loading, so menus and pages don't flicker. */
export const isRouteAllowed = (
  to: string,
  access: { permissions: string[] } | undefined
): boolean => {
  const needed = routePermission(to);
  return !needed || !access || access.permissions.includes(needed);
};
