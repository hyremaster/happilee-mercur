import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework"
import {
  isVendorResourceEnabled,
  VENDOR_PERMISSION_AREAS,
  vendorAreaOperations,
} from "@mercurjs/types"

import { getActorAccess } from "../../utils/vendor-access"

/**
 * GET /vendor/permissions: the permission catalogue for the selected store.
 * Areas whose store feature is off are listed separately, not offered.
 */
export const GET = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const actor = await getActorAccess(req)
  const enabled = VENDOR_PERMISSION_AREAS.filter((area) =>
    isVendorResourceEnabled(area.resource, actor.features)
  )
  const unavailable = VENDOR_PERMISSION_AREAS.filter(
    (area) => !isVendorResourceEnabled(area.resource, actor.features)
  ).map((area) => ({ resource: area.resource, label: area.label, feature: area.feature }))

  res.json({
    areas: enabled,
    unavailable,
    total: enabled.reduce((sum, area) => sum + vendorAreaOperations(area).length, 0),
  })
}
