import { AuthenticatedMedusaRequest, MedusaResponse } from "@medusajs/framework/http"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"

import { deleteAttributeWorkflow, updateAttributesWorkflow } from "../../../../workflows/attribute/workflows"
import { sellerAttributeIds } from "../../../../workflows/product-overview"
import type { VendorUpdateAttributeType } from "../../product-overview/validators"

const assertOwn = async (req: AuthenticatedMedusaRequest, id: string) => {
  const own = await sellerAttributeIds(req.scope, req.seller_context!.seller_id)
  if (!own.includes(id)) {
    throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "Only the store’s own attributes can be changed here. The marketplace sets the others.")
  }
}

// POST /vendor/attributes/:id: change one of the store's own attributes.
export const POST = async (req: AuthenticatedMedusaRequest<VendorUpdateAttributeType>, res: MedusaResponse) => {
  const id = req.params.id
  await assertOwn(req, id)
  const body = req.validatedBody
  const query = req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const { data: [current] } = await query.graph({ entity: "attribute", fields: ["id", "metadata", "possible_values.id", "possible_values.value"], filters: { id } })
  const existing = (current?.possible_values ?? []) as { id: string; value: string }[]
  const byValue = new Map(existing.map((v) => [v.value, v.id]))
  const metadata = { ...((current?.metadata ?? {}) as Record<string, unknown>), library: true, ...(body.unit !== undefined ? { unit: body.unit } : {}) }
  const { result } = await updateAttributesWorkflow(req.scope).run({
    input: {
      attributes: [
        {
          id,
          ...(body.name !== undefined ? { name: body.name } : {}),
          ...(body.is_required !== undefined ? { is_required: body.is_required } : {}),
          ...(body.is_filterable !== undefined ? { is_filterable: body.is_filterable } : {}),
          metadata,
          ...(body.values ? { possible_values: body.values.map((value, rank) => (byValue.has(value) ? { id: byValue.get(value), value, rank } : { value, rank })) } : {}),
          ...(body.product_category_ids ? { product_category_ids: body.product_category_ids.map((cid) => ({ id: cid })) } : {}),
        },
      ],
    },
  })
  res.json({ attribute: Array.isArray(result) ? result[0] : result })
}

// DELETE /vendor/attributes/:id: delete one of the store's own attributes.
export const DELETE = async (req: AuthenticatedMedusaRequest, res: MedusaResponse) => {
  const id = req.params.id
  await assertOwn(req, id)
  await deleteAttributeWorkflow(req.scope).run({ input: { id } })
  res.json({ id, object: "attribute", deleted: true })
}
