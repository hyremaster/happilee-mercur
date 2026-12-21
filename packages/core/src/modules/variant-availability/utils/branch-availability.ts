import { MedusaContainer } from "@medusajs/framework/types"
import { MercurModules } from "@mercurjs/types"

type BranchOffRow = {
  variant_id: string
  stock_location_id: string
  unavailable_until?: Date | string | null
}

type BranchOffReader = {
  listVariantLocationAvailabilities(
    filters: Record<string, unknown>,
    config?: { take?: number | null; select?: string[] }
  ): Promise<BranchOffRow[]>
}

export const branchKey = (variantId: string, locationId: string) => `${variantId}:${locationId}`

/** Still switched off: no end time, or the end time hasn't passed. */
export const isBranchOffActive = (row: Pick<BranchOffRow, "unavailable_until">, now = new Date()) =>
  !row.unavailable_until || new Date(row.unavailable_until).getTime() > now.getTime()

/**
 * The (variant, branch) pairs currently switched off, as `variant:location`
 * keys. Expired rows count as on. Empty when the module isn't loaded.
 */
export async function listBranchUnavailable(
  container: MedusaContainer,
  variantIds: string[],
  locationIds?: string[] | null,
  now = new Date()
): Promise<Set<string>> {
  const off = new Set<string>()
  const ids = [...new Set(variantIds.filter(Boolean))]
  if (!ids.length || (locationIds && !locationIds.length)) {
    return off
  }
  let service: BranchOffReader
  try {
    service = container.resolve<BranchOffReader>(MercurModules.VARIANT_AVAILABILITY)
  } catch {
    return off
  }
  const rows = await service.listVariantLocationAvailabilities(
    { variant_id: ids, ...(locationIds ? { stock_location_id: [...new Set(locationIds)] } : {}) },
    { take: null, select: ["variant_id", "stock_location_id", "unavailable_until"] }
  )
  for (const row of rows) {
    if (isBranchOffActive(row, now)) {
      off.add(branchKey(row.variant_id, row.stock_location_id))
    }
  }
  return off
}

/** Variant ids switched off at one branch. */
export async function listVariantsOffAtBranch(
  container: MedusaContainer,
  variantIds: string[],
  locationId: string | null | undefined
): Promise<Set<string>> {
  if (!locationId) {
    return new Set()
  }
  const keys = await listBranchUnavailable(container, variantIds, [locationId])
  return new Set([...keys].map((key) => key.slice(0, key.lastIndexOf(":"))))
}
