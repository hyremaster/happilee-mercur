import { MedusaContainer } from "@medusajs/framework"
import { IntegrationCapability, MercurModules } from "@mercurjs/types"

/**
 * Who owns a store's stock counts: `pos` when an enabled integration syncs
 * stock (GoFrugal), so the POS bill is the fulfilment; `manual` otherwise, so
 * staff fulfil orders here and Medusa takes the stock off.
 */
export type StoreStockMode = "pos" | "manual"

type IntegrationReader = {
  listStoreIntegrations(
    filters: { seller_id: string; is_enabled?: boolean },
    config?: { select?: string[] }
  ): Promise<Array<{ provider_id: string }>>
  supportsCapability(providerId: string, capability: IntegrationCapability): boolean
}

export async function resolveStoreStockMode(
  container: MedusaContainer,
  sellerId: string
): Promise<StoreStockMode> {
  let integration: IntegrationReader
  try {
    integration = container.resolve<IntegrationReader>(MercurModules.INTEGRATION)
  } catch {
    return "manual"
  }
  const connections = await integration.listStoreIntegrations(
    { seller_id: sellerId, is_enabled: true },
    { select: ["provider_id"] }
  )
  return connections.some((c) => {
    try {
      return integration.supportsCapability(c.provider_id, IntegrationCapability.STOCK)
    } catch {
      return false
    }
  })
    ? "pos"
    : "manual"
}
