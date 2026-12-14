import { model } from "@medusajs/framework/utils"
import { StoreDeliveryAreaType } from "@mercurjs/types"

/**
 * A native delivery area a store/branch serves:
 *  - `radius`: circle (`center_lat`, `center_lng`, `radius_km`)
 *  - `polygon`: custom GeoJSON Polygon (`polygon`)
 *  - `pincodes`: list of postal codes / prefix wildcards (`postal_codes`)
 *  - `all`: nationwide / unrestricted coverage
 *
 * `seller_id` and `stock_location_id` are plain text cross-module references
 * (no defineLink, app-layer joins). `area_sense_id` is nullable and retained
 * only for legacy migration traceability.
 */
const StoreDeliveryArea = model
  .define("StoreDeliveryArea", {
    id: model.id({ prefix: "sdarea" }).primaryKey(),
    seller_id: model.text(),
    area_sense_id: model.text().nullable(),
    area_name: model.text(),
    area_type: model.enum(StoreDeliveryAreaType).nullable(),
    is_active: model.boolean().default(true),
    center_lat: model.float().nullable(),
    center_lng: model.float().nullable(),
    radius_km: model.float().nullable(),
    polygon: model.json().nullable(),
    postal_codes: model.array().nullable(),
    /** The branch that delivers to this area; null means store-wide coverage. */
    stock_location_id: model.text().nullable(),
    metadata: model.json().nullable(),
  })
  .indexes([
    {
      name: "IDX_store_delivery_area_seller_area_unique",
      on: ["seller_id", "area_sense_id"],
      unique: true,
      where: "area_sense_id IS NOT NULL AND deleted_at IS NULL",
    },
    {
      name: "IDX_store_delivery_area_seller_id",
      on: ["seller_id"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_store_delivery_area_seller_location",
      on: ["seller_id", "stock_location_id"],
      where: "deleted_at IS NULL",
    },
    {
      name: "IDX_store_delivery_area_deleted_at",
      on: ["deleted_at"],
      where: "deleted_at IS NULL",
    },
  ])

export default StoreDeliveryArea
