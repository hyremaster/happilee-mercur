import { ExecArgs } from "@medusajs/framework/types"
import { syncIntegrationSalesWorkflow } from "@mercurjs/core/workflows"
import { IntegrationSyncStream, IntegrationSyncTrigger } from "@mercurjs/types"

/**
 * Loads a store's POS sales history into staging (D-053), one bill date at a
 * time at about one provider call per second. Read-only against the provider.
 * Default range: the 180 days ending yesterday (India time). Re-running the
 * same range resumes after the last completed day. Run against a live ERP
 * off-peak only (after 22:00 IST, D-036). Scheduled sales syncs start only
 * after a backfill has succeeded.
 *
 *   bunx medusa exec ./src/scripts/integration-backfill-sales.ts <seller_id> [provider_id] [from YYYY-MM-DD] [to YYYY-MM-DD]
 */
export default async function integrationBackfillSales({ container, args }: ExecArgs) {
  const [sellerId, providerId = "gofrugal", fromDate, toDate] = args ?? []
  if (!sellerId) {
    throw new Error(
      "Usage: medusa exec ./src/scripts/integration-backfill-sales.ts <seller_id> [provider_id] [from YYYY-MM-DD] [to YYYY-MM-DD]"
    )
  }

  const { result } = await syncIntegrationSalesWorkflow(container).run({
    input: {
      seller_id: sellerId,
      provider_id: providerId,
      stream: IntegrationSyncStream.SALES_BACKFILL,
      trigger: IntegrationSyncTrigger.MANUAL,
      from_date: fromDate,
      to_date: toDate,
    },
  })

  if (result.already_running) {
    process.stdout.write("Another sales sync is running for this store; try again later.\n")
    return
  }
  // Counts only: no customer data is printed.
  process.stdout.write(
    `${JSON.stringify({ status: result.run?.status, counts: result.run?.counts, error: result.run?.error })}\n`
  )
}
