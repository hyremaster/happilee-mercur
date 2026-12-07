import { MedusaService } from "@medusajs/framework/utils"

import {
  CategoryMerchandising,
  MegaMenuItem,
  MegaMenuSection,
  StorefrontSection,
} from "./models"

export default class StorefrontNavModuleService extends MedusaService({
  CategoryMerchandising,
  MegaMenuSection,
  MegaMenuItem,
  StorefrontSection,
}) {
  async listSellerPageSections(sellerId: string, pageSlug = "home") {
    return await this.listStorefrontSections(
      { seller_id: sellerId, page_slug: pageSlug.trim().toLowerCase() },
      {
        take: null,
        order: { rank: "ASC", created_at: "ASC" },
      }
    )
  }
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
