/**
 * Short-lived cache for the slow part of the store product list: which
 * products match, and their catalogue fields and prices. Stock, the per-branch
 * on/off switch and whether the store is open are never in here; the route
 * reads them on every request.
 *
 * Kept per API process and cleared by the clear-product-list-cache subscriber
 * whenever products or prices change. The TTL is the fallback for changes
 * without an event, such as a sale price starting at a set time.
 */

const TTL_MS = 60 * 1000
/** The server is small, and one page of 200 products is about 1 MB. */
const MAX_CHARS = 20 * 1000 * 1000

export type ProductListPage = {
  products: Record<string, unknown>[]
  count: number
}

type Entry = { json: string; expiresAt: number }

const entries = new Map<string, Entry>()
const pending = new Map<string, Promise<string>>()
let chars = 0
let generation = 0

const drop = (key: string) => {
  const entry = entries.get(key)
  if (entry) {
    chars -= entry.json.length
    entries.delete(key)
  }
}

export function clearProductListCache(): void {
  generation += 1
  entries.clear()
  pending.clear()
  chars = 0
}

/** Same page for the same key; every caller gets its own copy to change. */
export async function cachedProductListPage(
  key: string,
  load: () => Promise<ProductListPage>
): Promise<ProductListPage> {
  const hit = entries.get(key)
  if (hit && hit.expiresAt > Date.now()) {
    return JSON.parse(hit.json) as ProductListPage
  }
  drop(key)

  let loading = pending.get(key)
  if (!loading) {
    const startedIn = generation
    loading = load().then((page) => {
      const json = JSON.stringify(page)
      // Something changed while loading: answer this request, but don't keep it.
      if (startedIn === generation && json.length <= MAX_CHARS) {
        entries.set(key, { json, expiresAt: Date.now() + TTL_MS })
        chars += json.length
        for (const oldest of entries.keys()) {
          if (chars <= MAX_CHARS) break
          drop(oldest)
        }
      }
      return json
    })
    pending.set(key, loading)
    const settled = () => {
      if (pending.get(key) === loading) pending.delete(key)
    }
    loading.then(settled, settled)
  }
  return JSON.parse(await loading) as ProductListPage
}
