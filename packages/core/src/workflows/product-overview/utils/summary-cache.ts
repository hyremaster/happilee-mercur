import type { ProductSummary } from "./product-summary"

/** Served as is while younger than this. */
export const FRESH_MS = 30_000
/** Up to this age, served at once while a new copy is worked out in the background. */
export const MAX_STALE_MS = 5 * 60_000
/** A big catalogue's summaries take several MB, so only the latest copies are kept. */
const MAX_COPIES = 10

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

  /** `branchIds`: a member limited to these branches gets a copy counted for them. */
  async get(sellerId: string, load: Load, branchIds: string[] | null = null): Promise<ProductSummary[]> {
    const key = `${sellerId}|${branchIds ? [...branchIds].sort().join(",") : "all"}`
    const entry = this.entries.get(key)
    const age = entry ? this.now() - entry.at : Infinity
    if (entry && age < FRESH_MS) {
      return entry.rows
    }
    if (entry && age < MAX_STALE_MS) {
      // A failed refresh keeps the current copy; the next request tries again.
      this.refresh(sellerId, key, load).catch(() => undefined)
      return entry.rows
    }
    return this.refresh(sellerId, key, load)
  }

  /** Drops every copy of the store, whichever branches it covers. */
  invalidate(sellerId: string): void {
    for (const copies of [this.entries, this.loading]) {
      for (const key of [...copies.keys()]) {
        if (key.startsWith(`${sellerId}|`)) {
          copies.delete(key)
        }
      }
    }
    this.versions.set(sellerId, this.version(sellerId) + 1)
  }

  private version(sellerId: string): number {
    return this.versions.get(sellerId) ?? 0
  }

  private refresh(sellerId: string, key: string, load: Load): Promise<ProductSummary[]> {
    const running = this.loading.get(key)
    if (running) {
      return running
    }
    const version = this.version(sellerId)
    const promise = load()
      .then((rows) => {
        // Changed while loading: the rows may predate the change, so don't keep them.
        if (this.version(sellerId) === version) {
          this.store(key, rows)
        }
        return rows
      })
      .finally(() => {
        if (this.loading.get(key) === promise) {
          this.loading.delete(key)
        }
      })
    this.loading.set(key, promise)
    return promise
  }

  private store(key: string, rows: ProductSummary[]): void {
    const entry = { rows, at: this.now() }
    this.entries.delete(key)
    this.entries.set(key, entry)
    const oldest = this.entries.keys().next().value
    if (this.entries.size > MAX_COPIES && oldest) {
      this.entries.delete(oldest)
    }
    // Free the memory of stores nobody is looking at.
    setTimeout(() => {
      if (this.entries.get(key) === entry) {
        this.entries.delete(key)
      }
    }, MAX_STALE_MS).unref()
  }
}

export const summaryCache = new SummaryCache()
