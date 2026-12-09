import { MedusaService } from "@medusajs/framework/utils"

import { Brand } from "./models"

export default class BrandModuleService extends MedusaService({
  Brand,
}) {
  async findBySellerAndHandle(sellerId: string, handle: string) {
    const [brand] = await this.listBrands(
      { seller_id: sellerId, handle: handle.trim().toLowerCase() },
      { take: 1 }
    )
    return brand ?? null
  }
}
