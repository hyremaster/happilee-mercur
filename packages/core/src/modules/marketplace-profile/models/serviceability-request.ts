import { model } from "@medusajs/framework/utils"

/**
 * A customer asked to be told when a store delivers to their pincode
 * (FR-SVC-003, FR-ZONE-003). Only what demand analysis needs: the pincode, the
 * location rounded to about 100 m, and the customer when signed in (to count
 * each customer once). `seller_id` is a plain text cross-module reference.
 */
const ServiceabilityRequest = model
  .define("ServiceabilityRequest", {
    id: model.id({ prefix: "svreq" }).primaryKey(),
    seller_id: model.text(),
    postal_code: model.text(),
    latitude: model.float().nullable(),
    longitude: model.float().nullable(),
    customer_id: model.text().nullable(),
  })
  .indexes([
    {
      name: "IDX_serviceability_request_seller_created",
      on: ["seller_id", "created_at"],
      where: "deleted_at IS NULL",
    },
  ])

export default ServiceabilityRequest
