import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"

import { listVariantsOffAtBranch } from "../../../../modules/variant-availability/utils/branch-availability"
import { isVariantAvailable } from "../../../../modules/variant-availability/utils/is-variant-available"
import { allowedLocationIds } from "../../../utils/vendor-access/branch-scope"
import { resolveAvailabilityBranches } from "../../products/helpers"
import { VendorProductLookupParamsType } from "./validators"

type VariantRow = {
  id: string
  title: string | null
  sku: string | null
  barcode: string | null
  ean: string | null
  upc: string | null
  product_id: string
  product?: { id: string; title: string; thumbnail: string | null; status: string } | null
  variant_availability?: { is_available: boolean; unavailable_until: Date | null } | null
}

/**
 * GET /vendor/mobile/product-lookup?code=8901234567890
 * Scan-to-find: the store's variants whose SKU, barcode, EAN or UPC is exactly
 * `code`, with their product and availability. With `stock_location_id`, also
 * `branch`: whether it's on sale at that branch (store-wide and branch switch).
 */
export const GET = async (
  req: AuthenticatedMedusaRequest<unknown, VendorProductLookupParamsType>,
  res: MedusaResponse
) => {
  const sellerId = req.seller_context!.seller_id
  const code = req.validatedQuery.code.trim()
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)

  const { data } = await query.graph({
    entity: "variant",
    fields: [
      "id",
      "title",
      "sku",
      "barcode",
      "ean",
      "upc",
      "product_id",
      "product.id",
      "product.title",
      "product.thumbnail",
      "product.status",
      "variant_availability.is_available",
      "variant_availability.unavailable_until",
    ],
    filters: { $or: [{ sku: code }, { barcode: code }, { ean: code }, { upc: code }] },
    pagination: { take: 50 },
  })
  const rows = data as VariantRow[]
  if (!rows.length) {
    return res.json({ code, matches: [] })
  }

  const { data: owned } = await query.graph({
    entity: "product_seller",
    fields: ["product_id"],
    filters: { seller_id: sellerId, product_id: Array.from(new Set(rows.map((r) => r.product_id))) },
  })
  const ownedIds = new Set((owned as { product_id: string }[]).map((o) => o.product_id))
  const branchId = req.validatedQuery.stock_location_id
  if (branchId) {
    await resolveAvailabilityBranches(req.scope, sellerId, allowedLocationIds(req), [branchId])
  }
  const offHere = await listVariantsOffAtBranch(
    req.scope,
    rows.filter((row) => ownedIds.has(row.product_id)).map((row) => row.id),
    branchId
  )

  const matches = rows
    .filter((row) => ownedIds.has(row.product_id))
    .map((row) => ({
      matched_on: (["sku", "barcode", "ean", "upc"] as const).filter((key) => row[key] === code),
      product: row.product
        ? { id: row.product.id, title: row.product.title, thumbnail: row.product.thumbnail, status: row.product.status }
        : { id: row.product_id },
      variant: {
        id: row.id,
        title: row.title,
        sku: row.sku,
        barcode: row.barcode,
        is_available: row.variant_availability?.is_available ?? true,
        unavailable_until: row.variant_availability?.unavailable_until ?? null,
      },
      ...(branchId
        ? {
            branch: {
              location_id: branchId,
              switched_off: offHere.has(row.id),
              is_available: isVariantAvailable(row.variant_availability) && !offHere.has(row.id),
            },
          }
        : {}),
    }))
  res.json({ code, matches })
}
