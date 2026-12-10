import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { IEventBusModuleService, ILockingModule } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { SearchEvents } from "@mercurjs/types"

const COOLDOWN_SECONDS = 60

/**
 * Queue a search rebuild: one store (`seller_id`) or the whole marketplace
 * (zero-downtime swap). Runs in the background; returns 202 straight away.
 */
export const POST = async (
  req: AuthenticatedMedusaRequest<{ seller_id?: string }>,
  res: MedusaResponse
) => {
  const rawSellerId = (req.body as Record<string, unknown> | undefined)?.seller_id
  const sellerId =
    typeof rawSellerId === "string" && rawSellerId.trim() ? rawSellerId.trim() : undefined

  const key = `search:admin-reindex-request:${sellerId ?? "all"}`
  try {
    await req.scope
      .resolve<ILockingModule>(Modules.LOCKING)
      .acquire(key, { ownerId: `${key}:${Date.now()}`, expire: COOLDOWN_SECONDS })
  } catch {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "A search rebuild was requested in the last minute. Try again later."
    )
  }

  await req.scope.resolve<IEventBusModuleService>(Modules.EVENT_BUS).emit(
    sellerId
      ? { name: SearchEvents.SELLER_REINDEX_REQUESTED, data: { seller_id: sellerId } }
      : { name: SearchEvents.FULL_REINDEX_REQUESTED, data: {} }
  )
  res.status(202).json({ queued: true, scope: sellerId ? "seller" : "all" })
}
