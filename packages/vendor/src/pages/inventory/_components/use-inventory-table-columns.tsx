import { InventoryTypes, ProductVariantDTO } from "@medusajs/types"

import { Checkbox } from "@medusajs/ui"
import { createColumnHelper } from "@tanstack/react-table"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"
import { PlaceholderCell } from "@components/table/table-cells/common/placeholder-cell"
import { InventoryActions } from "./inventory-actions"


interface ExtendedInventoryItem extends InventoryTypes.InventoryItemDTO {
  variants?: (ProductVariantDTO & {
    product?: { id?: string; title?: string | null } | null
  })[] | null
  stocked_quantity?: number
  reserved_quantity?: number
  location_levels?: {
    available_quantity: number
    reserved_quantity: number
    stocked_quantity?: number
    location_id?: string
  }[]
}

const isGenericDefaultTitle = (value?: string | null) => {
  const normalized = value?.trim().toLowerCase() ?? ""
  return normalized === "" || normalized === "default" || normalized === "default variant"
}

const resolveInventoryDisplayTitle = (item: ExtendedInventoryItem) => {
  const rawTitle = item.title?.trim() ?? ""
  const linkedVariant = item.variants?.[0]
  const productTitle = linkedVariant?.product?.title?.trim() ?? ""

  if (isGenericDefaultTitle(rawTitle)) {
    return { primary: productTitle || rawTitle, secondary: null as string | null }
  }

  if (productTitle) {
    const lowerRaw = rawTitle.toLowerCase()
    const lowerProduct = productTitle.toLowerCase()
    if (lowerRaw === lowerProduct) {
      return { primary: productTitle, secondary: null }
    }
    if (
      lowerRaw.startsWith(`${lowerProduct} —`) ||
      lowerRaw.startsWith(`${lowerProduct} -`) ||
      lowerRaw.startsWith(`${lowerProduct} ·`)
    ) {
      return { primary: rawTitle, secondary: null }
    }
    return { primary: productTitle, secondary: rawTitle }
  }

  return { primary: rawTitle, secondary: null }
}

const columnHelper = createColumnHelper<ExtendedInventoryItem>()

export const useInventoryTableColumns = () => {
  const { t } = useTranslation()

  return useMemo(
    () => [
      columnHelper.display({
        id: "select",
        header: ({ table }) => {
          return (
            <Checkbox
              checked={
                table.getIsSomePageRowsSelected()
                  ? "indeterminate"
                  : table.getIsAllPageRowsSelected()
              }
              onCheckedChange={(value) =>
                table.toggleAllPageRowsSelected(!!value)
              }
            />
          )
        },
        cell: ({ row }) => {
          return (
            <Checkbox
              checked={row.getIsSelected()}
              onCheckedChange={(value) => row.toggleSelected(!!value)}
              onClick={(e) => {
                e.stopPropagation()
              }}
            />
          )
        },
      }),
      columnHelper.accessor("title", {
        header: t("fields.title"),
        cell: ({ row }) => {
          const { primary, secondary } = resolveInventoryDisplayTitle(
            row.original
          )

          if (!primary) {
            return <PlaceholderCell />
          }

          return (
            <div className="flex size-full items-center gap-1.5 overflow-hidden">
              <span className="truncate">{primary}</span>
              {secondary && (
                <span className="text-ui-fg-subtle shrink-0 truncate text-xs">
                  · {secondary}
                </span>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor("sku", {
        header: t("fields.sku"),
        cell: ({ getValue }) => {
          const sku = getValue() as string

          if (!sku) {
            return <PlaceholderCell />
          }

          return (
            <div className="flex size-full items-center overflow-hidden">
              <span className="truncate">{sku}</span>
            </div>
          )
        },
      }),
      columnHelper.accessor("location_levels", {
        header: t("inventory.reserved"),
        cell: ({ getValue }) => {
          const locations = getValue() as any[]

          const totalReserved = locations.reduce(
            (sum: number, level: any) => sum + level.reserved_quantity,
            0
          )

          if (Number.isNaN(totalReserved)) {
            return <PlaceholderCell />
          }

          return (
            <div className="flex size-full items-center overflow-hidden">
              <span className="truncate">{totalReserved}</span>
            </div>
          )
        },
      }),
      columnHelper.accessor("location_levels", {
        header: t("fields.inStock"),
        cell: ({ getValue }) => {
          const locations = getValue() as any[]
          const totalAvailable = locations.reduce(
            (sum: number, level: any) => sum + level.available_quantity,
            0
          )

          if (Number.isNaN(totalAvailable)) {
            return <PlaceholderCell />
          }

          return (
            <div className="flex size-full items-center overflow-hidden">
              <span className="truncate">{totalAvailable}</span>
            </div>
          )
        },
      }),
      columnHelper.display({
        id: "actions",
        cell: ({ row }) => <InventoryActions item={row.original} />,
      }),
    ],
    [t]
  )
}
