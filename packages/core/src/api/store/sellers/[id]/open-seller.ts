import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils"
import { SellerStatus } from "@mercurjs/types"

export async function assertOpenSeller(
  container: MedusaContainer,
  sellerId: string
): Promise<void> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const now = new Date()
  const { data: sellers } = await query.graph({
    entity: "seller",
    fields: ["id"],
    filters: {
      id: sellerId,
      status: SellerStatus.OPEN,
      $and: [
        { $or: [{ closed_from: null }, { closed_from: { $gt: now } }] },
        { $or: [{ closed_to: null }, { closed_to: { $lt: now } }] },
      ],
    },
  })

  if (!sellers.length) {
    throw new MedusaError(
      MedusaError.Types.NOT_FOUND,
      `Seller with id: ${sellerId} was not found or is not available`
    )
  }
}
