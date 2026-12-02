import { ExecArgs } from "@medusajs/framework/types"
import { reconcileIntegrationInventoryWorkflow } from "@mercurjs/core/workflows"
import { IntegrationSyncTrigger } from "@mercurjs/types"

/**
 * Runs the stock check for one store: compares inventory levels with staged
 * stock, corrects differences and records them on the run, like "Check stock
 * now". Uses staged data only; never calls the provider.
 *
 *   bunx medusa exec ./src/scripts/integration-reconcile-inventory.ts <seller_id> [provider_id]
 */
export default async function integrationReconcileInventory({ container, args }: ExecArgs) {
  const [sellerId, providerId = "gofrugal"] = args ?? []
  if (!sellerId) {
    throw new Error(
      "Usage: medusa exec ./src/scripts/integration-reconcile-inventory.ts <seller_id> [provider_id]"
    )
  }

  const { result } = await reconcileIntegrationInventoryWorkflow(container).run({
    input: {
      seller_id: sellerId,
      provider_id: providerId,
      trigger: IntegrationSyncTrigger.MANUAL,
    },
  })

  process.stdout.write(
    `${JSON.stringify({
      status: result.run?.status,
      counts: result.run?.counts,
      drifts: result.run?.details?.drifts?.length ?? 0,
      error: result.run?.error,
      already_running: result.already_running,
    })}\n`
  )
}
