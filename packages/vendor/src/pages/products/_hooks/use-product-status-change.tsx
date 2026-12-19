import { CheckCircle, EyeSlash } from "@medusajs/icons"
import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { HttpTypes } from "@mercurjs/types"

import type { Action } from "@components/common/action-menu"
import { useBatchUpdateProducts } from "@hooks/api/products"
import {
  listProductNames,
  nextProductStatus,
  ProductStatusTarget,
} from "../_lib/product-status"

/** Tells the user which products stayed in draft, and which went live with no image. */
export const useProductStatusNotices = () => {
  const { t } = useTranslation()

  const describe = (products: HttpTypes.VendorBatchProductNotice[]) => {
    const { names, more } = listProductNames(products)
    return more ? t("products.statusChange.namesAndMore", { names, count: more }) : names
  }

  return (result: HttpTypes.VendorBatchUpdateProductsResponse) => {
    if (result.without_image.length) {
      toast.warning(
        t("products.statusChange.withoutImage", { count: result.without_image.length }),
        { description: describe(result.without_image) }
      )
    }
    // Last, so it sits on top of the other messages.
    if (result.without_price.length) {
      toast.error(
        t("products.statusChange.withoutPrice", { count: result.without_price.length }),
        { description: describe(result.without_price) }
      )
    }
  }
}

export const useProductStatusChange = () => {
  const { t } = useTranslation()
  const { mutateAsync, isPending } = useBatchUpdateProducts()
  const showNotices = useProductStatusNotices()

  const changeStatus = async (ids: string[], status: ProductStatusTarget) => {
    if (!ids.length || isPending) {
      return
    }

    await mutateAsync(
      { update: ids.map((id) => ({ id, status })) },
      {
        onSuccess: (result) => {
          if (result.updated.length) {
            toast.success(
              t(`products.statusChange.${status}`, { count: result.updated.length })
            )
          }
          showNotices(result)
        },
        onError: (error) => {
          toast.error(error.message)
        },
      }
    ).catch(() => undefined)
  }

  /** The Publish or Move to draft entry for one product's menu. */
  const statusActions = (product: { id: string; status?: string | null }): Action[] => {
    const target = nextProductStatus(product.status)
    if (!target) {
      return []
    }
    return [
      {
        icon: target === "published" ? <CheckCircle /> : <EyeSlash />,
        label:
          target === "published" ? t("actions.publish") : t("products.statusChange.moveToDraft"),
        disabled: isPending,
        onClick: () => void changeStatus([product.id], target),
      },
    ]
  }

  return { changeStatus, statusActions }
}
