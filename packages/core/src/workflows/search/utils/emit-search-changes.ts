import { IEventBusModuleService, MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"

const EMIT_CHUNK = 2000

/**
 * Emit search change events in bounded chunks. Never throws: a search
 * problem must not fail an ERP sync. Failures are logged; the nightly
 * reconcile repairs anything missed.
 */
export async function emitSearchChanges(
  container: MedusaContainer,
  name: string,
  payload: { ids?: string[]; variant_ids?: string[] }
): Promise<void> {
  const ids = payload.ids ?? []
  const variantIds = payload.variant_ids ?? []
  if (!ids.length && !variantIds.length) {
    return
  }
  try {
    const eventBus = container.resolve<IEventBusModuleService>(Modules.EVENT_BUS)
    for (let i = 0; i < Math.max(ids.length, variantIds.length); i += EMIT_CHUNK) {
      await eventBus.emit({
        name,
        data: {
          ids: ids.slice(i, i + EMIT_CHUNK),
          variant_ids: variantIds.slice(i, i + EMIT_CHUNK),
        },
      })
    }
  } catch (err) {
    container
      .resolve(ContainerRegistrationKeys.LOGGER)
      .warn(`[search] could not emit ${name}: ${err instanceof Error ? err.message : String(err)}`)
  }
}
