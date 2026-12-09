import { readFileSync } from "fs"

import { ExecArgs } from "@medusajs/framework/types"
import { chronicRowsFromCsv, importRefillItems } from "@mercurjs/core/workflows"

/**
 * Loads a store's chronic-medicine list for refill reminders from a CSV sheet
 * (D-052): an "Item code" column, and an "Is Chronic" column when the sheet
 * lists more than the chronic items (only "yes" rows are kept). Optional
 * columns: "Group", "Default cycle days", "Note". Codes must be staged items of
 * the store's provider; unknown codes are reported and skipped. Prints counts
 * only.
 *
 *   bunx medusa exec ./src/scripts/refill-items-import.ts <seller_id> <sheet.csv> [provider_id] [merge|replace]
 */
export default async function refillItemsImport({ container, args }: ExecArgs) {
  const [sellerId, path, providerId = "gofrugal", mode = "merge"] = args ?? []
  if (!sellerId || !path || (mode !== "merge" && mode !== "replace")) {
    throw new Error(
      "Usage: medusa exec ./src/scripts/refill-items-import.ts <seller_id> <sheet.csv> [provider_id] [merge|replace]"
    )
  }

  const sheet = chronicRowsFromCsv(readFileSync(path, "utf8"))
  if (!sheet.rows.length) {
    throw new Error("No chronic items found in the sheet.")
  }

  const result = await importRefillItems(container, {
    seller_id: sellerId,
    provider_id: providerId,
    mode,
    rows: sheet.rows,
  })

  process.stdout.write(
    `${JSON.stringify({
      sheet_rows: sheet.total,
      not_chronic: sheet.not_chronic,
      bad_cycle_days: sheet.bad_cycle_days,
      imported: result.imported,
      updated: result.updated,
      deactivated: result.deactivated,
      flagged: result.flagged,
      unknown_items: result.unknown_items.length,
    })}\n`
  )
}
