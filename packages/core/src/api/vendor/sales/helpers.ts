import type { MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"

/** Customer groups must exist; a sale for a group nobody is in would never apply. */
export async function assertCustomerGroups(scope: MedusaContainer, ids: string[] | undefined): Promise<void> {
  if (!ids?.length) return
  const found = await scope.resolve(Modules.CUSTOMER).listCustomerGroups({ id: ids }, { select: ["id"], take: null })
  const known = new Set(found.map((g) => g.id))
  const missing = ids.filter((id) => !known.has(id))
  if (missing.length) {
    throw new MedusaError(MedusaError.Types.INVALID_DATA, `Customer groups not found: ${missing.join(", ")}`)
  }
}
