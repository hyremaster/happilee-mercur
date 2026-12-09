import { model } from "@medusajs/framework/utils"
import { MegaMenuTargetType } from "@mercurjs/types"

import MegaMenuSection from "./mega-menu-section"

const MegaMenuItem = model
  .define("mega_menu_item", {
    id: model.id({ prefix: "mmitem" }).primaryKey(),
    target_type: model.enum(Object.values(MegaMenuTargetType)),
    target_id: model.text().nullable(),
    label_override: model.text().nullable(),
    href_override: model.text().nullable(),
    rank: model.number().default(0),
    section: model.belongsTo(() => MegaMenuSection, {
      mappedBy: "items",
    }),
  })
  .indexes([
    {
      on: ["section_id", "rank"],
      name: "IDX_mega_menu_item_section_rank",
      where: "deleted_at IS NULL",
    },
    {
      on: ["deleted_at"],
      name: "IDX_mega_menu_item_deleted_at",
      where: "deleted_at IS NULL",
    },
  ])

export default MegaMenuItem
