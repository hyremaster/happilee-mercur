import type { ProductSummary } from "./product-summary"

/** Served as is while younger than this. */
export const FRESH_MS = 30_000
/** Up to this age, served at once while a new copy is worked out in the background. */
export const MAX_STALE_MS = 5 * 60_000
/** A big catalogue's summaries take several MB, so only the latest stores are kept. */
const MAX_STORES = 10

type Load = () => Promise<ProductSummary[]>
type Entry = { rows: ProductSummary[]; at: number }

/**
 * Whole-catalogue summaries (counts, filters, order of the Products page) per
 * store, kept briefly because working them out reads every product. Prices and
 * stock per branch of the rows shown are never cached. Any change made through
 * the vendor API drops the store's copy; changes from elsewhere (sync, orders)
 * show within MAX_STALE_MS.
 */
export class SummaryCache {
  private entries = new Map<string, Entry>()
  private loading = new Map<string, Promise<ProductSummary[]>>()
  private versions = new Map<string, number>()

  constructor(private readonly now: () => number = Date.now) {}

  async get(sellerId: string, load: Load): Promise<ProductSummary[]> {
    const entry = this.entries.get(sellerId)
    const age = entry ? this.now() - entry.at : Infinity
    if (entry && age < FRESH_MS) {
      return entry.rows
    }
    if (entry && age < MAX_STALE_MS) {
      // A failed refresh keeps the current copy; the next request tries again.
      this.refresh(sellerId, load).catch(() => undefined)
      return entry.rows
    }
    return this.refresh(sellerId, load)
  }

  invalidate(sellerId: string): void {
    this.entries.delete(sellerId)
    this.loading.delete(sellerId)
    this.versions.set(sellerId, this.version(sellerId) + 1)
  }

  private version(sellerId: string): number {
    return this.versions.get(sellerId) ?? 0
  }

  private refresh(sellerId: string, load: Load): Promise<ProductSummary[]> {
    const running = this.loading.get(sellerId)
    if (running) {
      return running
    }
    const version = this.version(sellerId)
    const promise = load()
      .then((rows) => {
        // Changed while loading: the rows may predate the change, so don't keep them.
        if (this.version(sellerId) === version) {
          this.store(sellerId, rows)
        }
        return rows
      })
      .finally(() => {
        if (this.loading.get(sellerId) === promise) {
          this.loading.delete(sellerId)
        }
      })
    this.loading.set(sellerId, promise)
    return promise
  }

  private store(sellerId: string, rows: ProductSummary[]): void {
    const entry = { rows, at: this.now() }
    this.entries.delete(sellerId)
    this.entries.set(sellerId, entry)
    const oldest = this.entries.keys().next().value
    if (this.entries.size > MAX_STORES && oldest) {
      this.entries.delete(oldest)
    }
    // Free the memory of stores nobody is looking at.
    setTimeout(() => {
      if (this.entries.get(sellerId) === entry) {
        this.entries.delete(sellerId)
      }
    }, MAX_STALE_MS).unref()
  }
}

export const summaryCache = new SummaryCache()
