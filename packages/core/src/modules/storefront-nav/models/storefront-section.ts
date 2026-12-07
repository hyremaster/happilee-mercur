import { model } from "@medusajs/framework/utils"
import { StorefrontSectionType } from "@mercurjs/types"

const StorefrontSection = model
  .define("storefront_section", {
    id: model.id({ prefix: "sfsec" }).primaryKey(),
    seller_id: model.text(),
    page_slug: model.text().default("home"),
    type: model.enum(Object.values(StorefrontSectionType)),
    title: model.text().nullable(),
    subtitle: model.text().nullable(),
    see_all_url: model.text().nullable(),
    config: model.json().default({}),
    rank: model.number().default(0),
    is_active: model.boolean().default(true),
    starts_at: model.dateTime().nullable(),
    ends_at: model.dateTime().nullable(),
  })
  .indexes([
    {
      on: ["seller_id", "page_slug", "rank"],
      name: "IDX_storefront_section_seller_page_rank",
      where: "deleted_at IS NULL",
    },
    {
      on: ["seller_id", "page_slug", "is_active"],
      name: "IDX_storefront_section_seller_page_active",
      where: "deleted_at IS NULL",
    },
    {
      on: ["deleted_at"],
      name: "IDX_storefront_section_deleted_at",
      where: "deleted_at IS NULL",
    },
  ])

export default StorefrontSection
