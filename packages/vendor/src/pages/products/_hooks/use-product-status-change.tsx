import { CheckCircle, EyeSlash } from "@medusajs/icons"
import { toast } from "@medusajs/ui"
import { useTranslation } from "react-i18next"
import { HttpTypes } from "@mercurjs/types"

import type { Action } from "@components/common/action-menu"
import { useBatchUpdateProducts } from "@hooks/api/products"
import {
  describeNotReady,
  nextProductStatus,
  ProductStatusTarget,
} from "../_lib/product-status"

/** Tells the user which products stayed off the store, and what each still needs. */
export const useProductStatusNotices = () => {
  const { t } = useTranslation()

  return (result: HttpTypes.VendorBatchUpdateProductsResponse) => {
    if (!result.not_ready.length) {
      return
    }
    const { names, more } = describeNotReady(result.not_ready, (check) =>
      t(`productWorkspace.checks.${check}`)
    )
    toast.error(
      t("products.statusChange.notReady", { count: result.not_ready.length }),
      {
        description: more
          ? t("products.statusChange.namesAndMore", { names, count: more })
          : names,
      }
    )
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
              status === "published"
                ? t("productWorkspace.toast.published", { count: result.updated.length })
                : t("productWorkspace.toast.offlineMany", { count: result.updated.length })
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

  /** The Put on store or Take off store entry for one product's menu. */
  const statusActions = (product: { id: string; status?: string | null }): Action[] => {
    const target = nextProductStatus(product.status)
    if (!target) {
      return []
    }
    return [
      {
        icon: target === "published" ? <CheckCircle /> : <EyeSlash />,
        label: target === "published" ? t("productWorkspace.putOn") : t("productWorkspace.takeOff"),
        disabled: isPending,
        onClick: () => void changeStatus([product.id], target),
      },
    ]
  }

  return { changeStatus, statusActions }
}
