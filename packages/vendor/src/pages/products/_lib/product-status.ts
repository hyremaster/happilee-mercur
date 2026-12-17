import { HttpTypes } from "@mercurjs/types"

export type ProductStatusTarget = "draft" | "published"

/** The status a product's menu offers: the other one of draft and published. */
export const nextProductStatus = (
  status: string | null | undefined
): ProductStatusTarget | null => {
  if (status === "draft") return "published"
  if (status === "published") return "draft"
  return null
}

const MAX_NAMES = 3

/** The first few product names, and how many are left out. */
export const listProductNames = (
  products: HttpTypes.VendorBatchProductNotice[]
): { names: string; more: number } => ({
  names: products
    .slice(0, MAX_NAMES)
    .map((p) => p.title)
    .join(", "),
  more: Math.max(0, products.length - MAX_NAMES),
})
