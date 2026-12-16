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
  /**
   * The seller's storefront pages: each page slug with its number of sections.
   * `home` always comes first, even with no sections; the rest follow by slug.
   */
  async listSellerPages(
    sellerId: string
  ): Promise<{ slug: string; section_count: number }[]> {
    const sections = await this.listStorefrontSections(
      { seller_id: sellerId },
      { take: null, select: ["page_slug"] }
    )
    const counts = new Map<string, number>([["home", 0]])
    for (const section of sections) {
      counts.set(section.page_slug, (counts.get(section.page_slug) ?? 0) + 1)
    }
    return [...counts.entries()]
      .map(([slug, section_count]) => ({ slug, section_count }))
      .sort((a, b) =>
        a.slug === "home" ? -1 : b.slug === "home" ? 1 : a.slug.localeCompare(b.slug)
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
