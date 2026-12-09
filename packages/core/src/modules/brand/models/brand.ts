import { model } from "@medusajs/framework/utils"

const Brand = model
  .define("brand", {
    id: model.id({ prefix: "brnd" }).primaryKey(),
    seller_id: model.text(),
    name: model.text().searchable(),
    handle: model.text(),
    logo_url: model.text().nullable(),
    description: model.text().nullable(),
    is_featured: model.boolean().default(false),
    rank: model.number().default(0),
    is_active: model.boolean().default(true),
    metadata: model.json().nullable(),
  })
  .indexes([
    {
      on: ["seller_id", "handle"],
      name: "IDX_brand_seller_handle_unique",
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      on: ["seller_id", "is_active", "is_featured", "rank"],
      name: "IDX_brand_seller_featured_rank",
      where: "deleted_at IS NULL",
    },
    {
      on: ["deleted_at"],
      name: "IDX_brand_deleted_at",
      where: "deleted_at IS NULL",
    },
  ])

export default Brand
