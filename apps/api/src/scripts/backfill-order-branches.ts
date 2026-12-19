import { ExecArgs } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import { MercurModules } from "@mercurjs/types"
import { computeOrderBranchOptions } from "@mercurjs/core/workflows/marketplace-profile/utils/order-branch-options"

type OrderExtensionService = {
  listOrderExtensions(
    filters: Record<string, unknown>,
    config: { select: string[]; take: null }
  ): Promise<{ id: string; order_id: string; seller_id: string }[]>
  updateOrderExtensions(data: { id: string; fulfilment_location_id: string }[]): Promise<unknown>
}

/**
 * One-time backfill of `order_extension.fulfilment_location_id` for orders
 * placed before the column existed, so branch-limited staff see them. The
 * branch is worked out the same way "Move to another branch" does (fulfilment,
 * then booked slot, then shipping option).
 *
 * Usage (dry run first):
 *   bunx medusa exec ./src/scripts/backfill-order-branches.ts dry
 *   bunx medusa exec ./src/scripts/backfill-order-branches.ts
 */
export default async function backfillOrderBranches({ container, args }: ExecArgs) {
  const logger = container.resolve(ContainerRegistrationKeys.LOGGER)
  const dryRun = (args ?? []).includes("dry")
  const profile = container.resolve<OrderExtensionService>(MercurModules.MARKETPLACE_PROFILE)

  const missing = await profile.listOrderExtensions(
    { fulfilment_location_id: null },
    { select: ["id", "order_id", "seller_id"], take: null }
  )
  logger.info(`[backfill-order-branches] ${missing.length} orders without a branch${dryRun ? " (dry run)" : ""}`)

  let filled = 0
  let unknown = 0
  for (const extension of missing) {
    const { current_location_id: branch } = await computeOrderBranchOptions(
      container,
      extension.seller_id,
      extension.order_id
    )
    if (!branch) {
      unknown += 1
      continue
    }
    if (!dryRun) {
      await profile.updateOrderExtensions([{ id: extension.id, fulfilment_location_id: branch }])
    }
    filled += 1
  }

  logger.info(
    `[backfill-order-branches] ${dryRun ? "would fill" : "filled"} ${filled}, branch unknown for ${unknown}`
  )
}
