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

/**
 * The first few products, each with what it still needs, and how many are
 * left out. `label` turns a missing check into its display name.
 */
export const describeNotReady = (
  products: HttpTypes.VendorBatchProductNotice[],
  label: (check: HttpTypes.VendorBatchProductNotice["missing"][number]) => string
): { names: string; more: number } => ({
  names: products
    .slice(0, MAX_NAMES)
    .map((p) => (p.missing.length ? `${p.title} (${p.missing.map(label).join(", ")})` : p.title))
    .join(", "),
  more: Math.max(0, products.length - MAX_NAMES),
})
