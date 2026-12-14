import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, toHandle } from "@medusajs/framework/utils"
import { syncSearchIndexWorkflow } from "@mercurjs/core/workflows/search"

/**
 * One-time SEO URL backfill:
 * 1. Strips trailing `-<external_id>` from GoFrugal-projected `store_product_handle`
 *    rows (e.g. `reheptin-tablet-80037222` -> `reheptin-tablet`), appending `-2`, `-3`
 *    only when another product in the same store already owns that clean slug.
 * 2. Cleans legacy `/c/<sellerPrefix>-...` URLs in `storefront_section` (`see_all_url`
 *    and `config.cta_url`).
 * 3. Re-indexes Typesense search for every modified seller.
 *
 * Usage:
 *   bunx medusa exec ./src/scripts/backfill-seo-handles.ts [seller_handle]
 */
function sellerCategoryPrefix(sellerId: string): string {
  return sellerId.replace(/[^a-z0-9]/gi, "").slice(-8).toLowerCase()
}

function stripCategoryUrlPrefix(sellerId: string, url: string): string {
  const trimmed = url.trim()
  if (!trimmed.startsWith("/c/")) return url
  const prefix = sellerCategoryPrefix(sellerId)
  if (!prefix) return url
  const marker = `${prefix}-`
  const [pathPart, ...rest] = trimmed.split("?")
  const cleaned = pathPart
    .split("/")
    .map((seg, idx) =>
      idx >= 2 && seg.toLowerCase().startsWith(marker) && seg.length > marker.length
        ? seg.slice(marker.length)
        : seg
    )
    .join("/")
  return rest.length ? `${cleaned}?${rest.join("?")}` : cleaned
}

export default async function backfillSeoHandles({
  container,
  args,
}: ExecArgs) {
  const dryRun = args.includes("--dry-run")
  const targetHandle = args.find((a) => !a.startsWith("--")) ?? null
  const pg = container.resolve(ContainerRegistrationKeys.PG_CONNECTION) as any

  const sellers: Array<{ id: string; handle: string; name: string }> =
    targetHandle
      ? await pg("seller")
          .select("id", "handle", "name")
          .where("handle", targetHandle)
          .whereNull("deleted_at")
      : await pg("seller").select("id", "handle", "name").whereNull("deleted_at")

  if (!sellers.length) {
    console.log("No matching sellers found.")
    return
  }

  const sellersToReindex: string[] = []

  for (const seller of sellers) {
    // 1. Clean product handles ending in -<external_id>
    const rows: Array<{
      id: string
      product_id: string
      handle: string
      title: string | null
      external_id: string | null
      status: string | null
    }> = await pg("store_product_handle as sph")
      .join("product as p", "p.id", "sph.product_id")
      .select(
        "sph.id",
        "sph.product_id",
        "sph.handle",
        "p.title",
        "p.status",
        pg.raw(`p.metadata->'integration'->>'external_id' as external_id`)
      )
      .where("sph.seller_id", seller.id)
      .whereNull("sph.deleted_at")
      .whereNull("p.deleted_at")
      .orderByRaw(
        `CASE WHEN p.status = 'published' THEN 0 ELSE 1 END, sph.created_at ASC, sph.id ASC`
      )

    const usedHandles = new Set<string>(rows.map((r) => r.handle))
    const updates: Array<{ id: string; oldHandle: string; newHandle: string }> =
      []

    for (const row of rows) {
      const extId = row.external_id?.trim()
      if (!extId) continue
      const extSlug = toHandle(extId)
      if (!extSlug) continue
      const suffix = `-${extSlug}`
      if (!row.handle.endsWith(suffix)) continue

      const stripped = row.handle.slice(0, -suffix.length)
      const base = stripped || (row.title ? toHandle(row.title) : "")
      if (!base) continue

      // Release current handle so we can evaluate clean candidates fairly
      usedHandles.delete(row.handle)

      let chosen = base
      if (usedHandles.has(chosen)) {
        let n = 2
        while (usedHandles.has(`${base}-${n}`)) {
          n++
        }
        chosen = `${base}-${n}`
      }

      usedHandles.add(chosen)
      if (chosen !== row.handle) {
        updates.push({ id: row.id, oldHandle: row.handle, newHandle: chosen })
      }
    }

    console.log(
      `[${seller.handle}] Product handles: ${rows.length} total, ${updates.length} to clean` +
        (dryRun ? " (DRY RUN)" : "")
    )
    if (updates.length > 0) {
      console.log(
        `  Samples: ${updates
          .slice(0, 5)
          .map((u) => `${u.oldHandle} -> ${u.newHandle}`)
          .join(", ")}`
      )
    }

    if (!dryRun && updates.length > 0) {
      await pg.transaction(async (trx: any) => {
        // Two-pass bulk VALUES update avoids transient unique collisions and
        // updates 30k+ rows in < 1s.
        const CHUNK = 2000
        for (let i = 0; i < updates.length; i += CHUNK) {
          const slice = updates.slice(i, i + CHUNK)
          const placeholders = slice.map(() => "(?, ?)").join(", ")
          const bindings = slice.flatMap((u) => [u.id, `__tmp_${u.id}`])
          await trx.raw(
            `UPDATE "store_product_handle" AS sph SET handle = v.handle FROM (VALUES ${placeholders}) AS v(id, handle) WHERE sph.id = v.id`,
            bindings
          )
        }
        for (let i = 0; i < updates.length; i += CHUNK) {
          const slice = updates.slice(i, i + CHUNK)
          const placeholders = slice.map(() => "(?, ?)").join(", ")
          const bindings = slice.flatMap((u) => [u.id, u.newHandle])
          await trx.raw(
            `UPDATE "store_product_handle" AS sph SET handle = v.handle, updated_at = NOW() FROM (VALUES ${placeholders}) AS v(id, handle) WHERE sph.id = v.id`,
            bindings
          )
        }
      })
      sellersToReindex.push(seller.id)
    }

    // 2. Clean legacy /c/<prefix>-... URLs in storefront_section
    const sections: Array<{
      id: string
      see_all_url: string | null
      config: Record<string, unknown> | null
    }> = await pg("storefront_section")
      .select("id", "see_all_url", "config")
      .where("seller_id", seller.id)
      .whereNull("deleted_at")

    let cleanedSections = 0
    for (const sec of sections) {
      const nextSeeAll =
        typeof sec.see_all_url === "string"
          ? stripCategoryUrlPrefix(seller.id, sec.see_all_url)
          : sec.see_all_url
      const cfg = sec.config && typeof sec.config === "object" ? { ...sec.config } : null
      let cfgChanged = false
      if (cfg && typeof cfg.cta_url === "string") {
        const cleanedCta = stripCategoryUrlPrefix(seller.id, cfg.cta_url)
        if (cleanedCta !== cfg.cta_url) {
          cfg.cta_url = cleanedCta
          cfgChanged = true
        }
      }
      if (nextSeeAll !== sec.see_all_url || cfgChanged) {
        cleanedSections++
        if (!dryRun) {
          await pg("storefront_section")
            .where("id", sec.id)
            .update({
              see_all_url: nextSeeAll,
              config: cfg,
              updated_at: new Date(),
            })
        }
      }
    }
    if (cleanedSections > 0) {
      console.log(
        `[${seller.handle}] Cleaned ${cleanedSections} storefront_section URL(s)`
      )
    }
  }

  // 3. Re-index Typesense for updated sellers (or target seller even if only category prefixes changed)
  if (!dryRun) {
    const uniqueReindex = new Set(sellersToReindex)
    if (targetHandle && sellers[0]) {
      uniqueReindex.add(sellers[0].id)
    }
    for (const sellerId of uniqueReindex) {
      console.log(`Re-indexing Typesense search for seller ${sellerId}...`)
      try {
        const { result } = await syncSearchIndexWorkflow(container).run({
          input: { seller_id: sellerId },
        })
        console.log(`  Search re-index result:`, JSON.stringify(result))
      } catch (err) {
        console.error(
          `  Search re-index failed for ${sellerId}:`,
          err instanceof Error ? err.message : String(err)
        )
      }
    }
  }
}
