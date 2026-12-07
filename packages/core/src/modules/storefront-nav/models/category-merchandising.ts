import { model } from "@medusajs/framework/utils"

import MegaMenuSection from "./mega-menu-section"

const CategoryMerchandising = model
  .define("category_merchandising", {
    id: model.id({ prefix: "catm" }).primaryKey(),
    seller_id: model.text(),
    product_category_id: model.text(),
    nav_label: model.text().nullable(),
    show_in_nav: model.boolean().default(true),
    show_in_home_tiles: model.boolean().default(true),
    nav_rank: model.number().default(0),
    tile_image_url: model.text().nullable(),
    mega_image_url: model.text().nullable(),
    accent_tint: model.text().nullable(),
    mega_cta_url: model.text().nullable(),
    metadata: model.json().nullable(),
    sections: model.hasMany(() => MegaMenuSection, {
      mappedBy: "category_merchandising",
    }),
  })
  .cascades({
    delete: ["sections"],
  })
  .indexes([
    {
      on: ["seller_id", "product_category_id"],
      name: "IDX_cat_merch_seller_category_unique",
      unique: true,
      where: "deleted_at IS NULL",
    },
    {
      on: ["seller_id", "show_in_nav", "nav_rank"],
      name: "IDX_cat_merch_seller_nav_rank",
      where: "deleted_at IS NULL",
    },
    {
      on: ["deleted_at"],
      name: "IDX_cat_merch_deleted_at",
      where: "deleted_at IS NULL",
    },
  ])

export default CategoryMerchandising
