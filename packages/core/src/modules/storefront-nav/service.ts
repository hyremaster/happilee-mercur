import { MedusaService } from "@medusajs/framework/utils"

import {
  CategoryMerchandising,
  MegaMenuItem,
  MegaMenuSection,
} from "./models"

export default class StorefrontNavModuleService extends MedusaService({
  CategoryMerchandising,
  MegaMenuSection,
  MegaMenuItem,
}) {
  async listSellerMerchandisingWithSections(sellerId: string) {
    return await this.listCategoryMerchandisings(
      { seller_id: sellerId },
      {
        take: null,
        relations: ["sections", "sections.items"],
        order: { nav_rank: "ASC" },
      }
    )
  }

  async findCategoryMerchandisingWithSections(
    sellerId: string,
    productCategoryId: string
  ) {
    const [row] = await this.listCategoryMerchandisings(
      { seller_id: sellerId, product_category_id: productCategoryId },
      {
        take: 1,
        relations: ["sections", "sections.items"],
      }
    )
    return row ?? null
  }
}
