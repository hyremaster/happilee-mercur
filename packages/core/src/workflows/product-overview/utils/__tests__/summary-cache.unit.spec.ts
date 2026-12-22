import { describe, expect, it } from "bun:test"

import type { ProductSummary } from "../product-summary"
import { FRESH_MS, MAX_STALE_MS, SummaryCache } from "../summary-cache"

const row = (id: string) => [{ id } as ProductSummary]
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const setup = () => {
  const clock = { now: 1_000 }
  let loads = 0
  const cache = new SummaryCache(() => clock.now)
  const load = async () => row(`load-${++loads}`)
  const read = async () => (await cache.get("store", load))[0].id
  return { clock, cache, read, loads: () => loads }
}

describe("product summary cache", () => {
  it("reuses a fresh copy and shares a load already running", async () => {
    const { read, loads } = setup()
    expect(await Promise.all([read(), read()])).toEqual(["load-1", "load-1"])
    expect(await read()).toBe("load-1")
    expect(loads()).toBe(1)
  })

  it("serves an ageing copy at once and refreshes it in the background", async () => {
    const { clock, read } = setup()
    await read()
    clock.now += FRESH_MS
    expect(await read()).toBe("load-1")
    await flush()
    expect(await read()).toBe("load-2")
  })

  it("loads again when the copy is too old", async () => {
    const { clock, read } = setup()
    await read()
    clock.now += MAX_STALE_MS
    expect(await read()).toBe("load-2")
  })

  it("loads again after a change, for that store only", async () => {
    const { cache, read } = setup()
    await read()
    cache.invalidate("other")
    expect(await read()).toBe("load-1")
    cache.invalidate("store")
    expect(await read()).toBe("load-2")
  })

  it("doesn't keep rows read before a change finished", async () => {
    const cache = new SummaryCache()
    let release: (rows: ProductSummary[]) => void = () => undefined
    const slow = cache.get("store", () => new Promise((resolve) => (release = resolve)))
    cache.invalidate("store")
    release(row("before"))
    await slow
    expect((await cache.get("store", async () => row("after")))[0].id).toBe("after")
  })

  it("doesn't keep a failed load", async () => {
    const cache = new SummaryCache()
    await expect(cache.get("store", async () => Promise.reject(new Error("db")))).rejects.toThrow("db")
    expect((await cache.get("store", async () => row("ok")))[0].id).toBe("ok")
  })
})
