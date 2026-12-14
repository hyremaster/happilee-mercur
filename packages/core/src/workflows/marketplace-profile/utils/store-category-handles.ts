/**
 * Store-scoped category handle helpers.
 *
 * Medusa's `product_category.handle` is globally unique across all sellers.
 * Internally we store `<sellerPrefix>-<slug>` (where `<sellerPrefix>` is the
 * last 8 alphanumeric characters of `seller_id`, lowercased) so two stores can
 * both have a `beauty-cosmetics` category without colliding in Medusa.
 *
 * Public store APIs, search indexing, and vendor category responses strip the
 * seller's own prefix so URLs stay clean (`/c/beauty-cosmetics/skincare`).
 */

export function sellerCategoryPrefix(sellerId: string): string {
  return sellerId.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase()
}

export function slugifyCategoryHandle(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
}

/**
 * Strips the seller's deterministic `<prefix>-` from an internal category
 * handle so callers get clean SEO slugs (e.g. `q4f8984e-beauty` -> `beauty`).
 */
export function toPublicCategoryHandle(
  sellerId: string,
  handle: string
): string
export function toPublicCategoryHandle(
  sellerId: string,
  handle: string | null | undefined
): string | null
export function toPublicCategoryHandle(
  sellerId: string,
  handle: string | null | undefined
): string | null {
  if (!handle) return handle ?? null
  const prefix = sellerCategoryPrefix(sellerId)
  if (!prefix) return handle
  const marker = `${prefix}-`
  if (handle.toLowerCase().startsWith(marker) && handle.length > marker.length) {
    return handle.slice(marker.length)
  }
  return handle
}

/**
 * Builds the globally unique internal Medusa handle `<prefix>-<slug>`.
 * Idempotent: passing an already-prefixed handle won't double-prefix it.
 */
export function toInternalCategoryHandle(
  sellerId: string,
  handle?: string | null,
  fallbackName?: string | null
): string {
  const prefix = sellerCategoryPrefix(sellerId)
  const raw = (handle?.trim() || fallbackName?.trim() || "category")
  const stripped = toPublicCategoryHandle(sellerId, raw) ?? raw
  const base = slugifyCategoryHandle(stripped) || "category"
  return prefix ? `${prefix}-${base}` : base
}

/**
 * Rewrites legacy `/c/<prefix>-cat/<prefix>-sub` storefront paths (e.g. in
 * banner `cta_url` or section `see_all_url`) to clean `/c/cat/sub` paths.
 */
export function toPublicCategoryUrl(
  sellerId: string,
  url: string | null | undefined
): string | null {
  if (typeof url !== "string") return url ?? null
  const trimmed = url.trim()
  if (!trimmed.startsWith("/c/")) return url

  const prefix = sellerCategoryPrefix(sellerId)
  if (!prefix) return url

  const [pathPart, ...rest] = trimmed.split("?")
  const segments = pathPart.split("/")
  // segments: ["", "c", "<cat>", "<sub?>", ...]
  const cleaned = segments.map((seg, idx) =>
    idx >= 2 && seg ? toPublicCategoryHandle(sellerId, seg) : seg
  )
  const rebuilt = cleaned.join("/")
  return rest.length ? `${rebuilt}?${rest.join("?")}` : rebuilt
}

type CategoryRef = {
  handle?: string | null
  parent_category?: { handle?: string | null } | null
}

/** Strips the seller prefix on `categories[].handle` and `parent_category.handle` in place. */
export function applyPublicCategoryHandlesToProducts(
  sellerId: string,
  products: Array<{ categories?: CategoryRef[] | null }>
): void {
  for (const product of products) {
    if (!Array.isArray(product?.categories)) continue
    for (const cat of product.categories) {
      if (cat?.handle) {
        cat.handle = toPublicCategoryHandle(sellerId, cat.handle)
      }
      if (cat?.parent_category?.handle) {
        cat.parent_category.handle = toPublicCategoryHandle(
          sellerId,
          cat.parent_category.handle
        )
      }
    }
  }
}
