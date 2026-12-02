import { MedusaResponse, MedusaStoreRequest } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { SellerStatus } from "@mercurjs/types"
import { z } from "zod"

import { findServingBranch } from "../../../../../workflows/marketplace-profile/utils/branch-serviceability"

const coordinate = z.coerce.number().finite()

const ServiceabilityQuery = z
  .object({
    postal_code: z.string().trim().min(3).max(12).optional(),
    latitude: coordinate.min(-90).max(90).optional(),
    longitude: coordinate.min(-180).max(180).optional(),
  })
  .refine((q) => (q.latitude === undefined) === (q.longitude === undefined), {
    message: "Send latitude and longitude together.",
  })
  .refine((q) => !!q.postal_code || q.latitude !== undefined, {
    message: "Send a pincode (postal_code) or latitude and longitude.",
  })

/**
 * GET /store/sellers/:id/serviceability?postal_code=695004[&latitude=&longitude=]
 *
 * Whether the store delivers to the customer's pincode, and which branch
 * serves it. The storefront passes `location_id` to the products list to show
 * that branch's stock; `deliverable: false` means delivery isn't available.
 */
export const GET = async (req: MedusaStoreRequest, res: MedusaResponse) => {
  const parsed = ServiceabilityQuery.safeParse(req.query)
  if (!parsed.success) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      parsed.error.issues.map((issue) => issue.message).join(" ")
    )
  }

  const sellerId = req.params.id
  const { data: sellers } = await req.scope.resolve(ContainerRegistrationKeys.QUERY).graph({
    entity: "seller",
    fields: ["id"],
    filters: { id: sellerId, status: SellerStatus.OPEN },
  })
  if (!sellers.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Seller with id: ${sellerId} was not found or is not available`
    )
  }

  res.json(await findServingBranch(req.scope, sellerId, parsed.data))
}
