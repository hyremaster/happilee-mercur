import type { StoreNavigationResponse } from "@mercurjs/types"

import { clearAllPageCache, invalidateSellerPageCache } from "./page-cache"
import { clearProductListCache } from "./product-list-cache"

const NAV_CACHE_TTL_MS = 5 * 60 * 1000
const MAX_CACHE_ENTRIES = 500

type CacheEntry = {
  value: StoreNavigationResponse
  expiresAt: number
}

const navCache = new Map<string, CacheEntry>()

export function getCachedSellerNavigation(
  sellerId: string
): StoreNavigationResponse | null {
  const entry = navCache.get(sellerId)
  if (!entry) {
    return null
  }
  if (Date.now() >= entry.expiresAt) {
    navCache.delete(sellerId)
    return null
  }
  return entry.value
}

export function setCachedSellerNavigation(
  sellerId: string,
  value: StoreNavigationResponse
): void {
  if (navCache.size >= MAX_CACHE_ENTRIES && !navCache.has(sellerId)) {
    const oldestKey = navCache.keys().next().value
    if (oldestKey) {
      navCache.delete(oldestKey)
    }
  }
  navCache.set(sellerId, {
    value,
    expiresAt: Date.now() + NAV_CACHE_TTL_MS,
  })
}

export function invalidateSellerNavigationCache(sellerId: string): void {
  navCache.delete(sellerId)
  invalidateSellerPageCache(sellerId)
  clearProductListCache()
}

export function clearAllNavigationCache(): void {
  navCache.clear()
  clearAllPageCache()
  clearProductListCache()
}
