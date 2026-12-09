import { model } from "@medusajs/framework/utils"
import { MegaMenuMode, MegaMenuSourceType } from "@mercurjs/types"

import CategoryMerchandising from "./category-merchandising"
import MegaMenuItem from "./mega-menu-item"

const MegaMenuSection = model
  .define("mega_menu_section", {
    id: model.id({ prefix: "mmsec" }).primaryKey(),
    title: model.text(),
    source_type: model.enum(Object.values(MegaMenuSourceType)),
    attribute_handle: model.text().nullable(),
    mode: model
      .enum(Object.values(MegaMenuMode))
      .default(MegaMenuMode.CURATED),
    max_items: model.number().default(8),
    show_view_all: model.boolean().default(false),
    rank: model.number().default(0),
    is_active: model.boolean().default(true),
    category_merchandising: model.belongsTo(() => CategoryMerchandising, {
      mappedBy: "sections",
    }),
    items: model.hasMany(() => MegaMenuItem, {
      mappedBy: "section",
    }),
  })
  .cascades({
    delete: ["items"],
  })
  .indexes([
    {
      on: ["category_merchandising_id", "rank"],
      name: "IDX_mega_menu_section_cat_rank",
      where: "deleted_at IS NULL",
    },
    {
      on: ["deleted_at"],
      name: "IDX_mega_menu_section_deleted_at",
      where: "deleted_at IS NULL",
    },
  ])

export default MegaMenuSection
