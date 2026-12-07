import type { ResolvedStorefrontSection } from "@mercurjs/types"

const PAGE_CACHE_TTL_MS = 2 * 60 * 1000
const MAX_PAGE_CACHE_ENTRIES = 500

type PageCacheEntry = {
  sections: ResolvedStorefrontSection[]
  expiresAt: number
}

const pageCache = new Map<string, PageCacheEntry>()

export function buildPageCacheKey(
  sellerId: string,
  pageSlug: string,
  locationId: string | null,
  hydrate: boolean
): string {
  return `${sellerId}::${pageSlug.toLowerCase()}::${locationId ?? "all"}::${hydrate ? "1" : "0"}`
}

export function getCachedPageSections(
  key: string
): ResolvedStorefrontSection[] | null {
  const entry = pageCache.get(key)
  if (!entry) {
    return null
  }
  if (Date.now() >= entry.expiresAt) {
    pageCache.delete(key)
    return null
  }
  return entry.sections
}

export function setCachedPageSections(
  key: string,
  sections: ResolvedStorefrontSection[],
  customExpiresAtMs?: number | null
): void {
  if (pageCache.size >= MAX_PAGE_CACHE_ENTRIES && !pageCache.has(key)) {
    const oldestKey = pageCache.keys().next().value
    if (oldestKey) {
      pageCache.delete(oldestKey)
    }
  }
  const defaultExpiry = Date.now() + PAGE_CACHE_TTL_MS
  const expiresAt =
    customExpiresAtMs && customExpiresAtMs < defaultExpiry
      ? customExpiresAtMs
      : defaultExpiry
  if (expiresAt <= Date.now()) {
    return
  }
  pageCache.set(key, { sections, expiresAt })
}

export function invalidateSellerPageCache(sellerId: string): void {
  const prefix = `${sellerId}::`
  for (const key of Array.from(pageCache.keys())) {
    if (key.startsWith(prefix)) {
      pageCache.delete(key)
    }
  }
}

export function clearAllPageCache(): void {
  pageCache.clear()
}
