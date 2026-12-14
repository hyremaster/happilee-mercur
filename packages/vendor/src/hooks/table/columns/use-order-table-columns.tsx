import { Buildings, Clock } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Badge, Text, Tooltip } from "@medusajs/ui"
import { StoreFeatureKey } from "@mercurjs/types"
import {
  ColumnDef,
  ColumnDefBase,
  createColumnHelper,
} from "@tanstack/react-table"
import { useMemo } from "react"
import { format, isToday, isTomorrow } from "date-fns"

import { DateHeader } from "../../../components/table/table-cells/common/date-cell"
import {
  CustomerCell,
  CustomerHeader,
} from "../../../components/table/table-cells/order/customer-cell"
import {
  DisplayIdCell,
  DisplayIdHeader,
} from "../../../components/table/table-cells/order/display-id-cell"
import {
  FulfillmentStatusCell,
  FulfillmentStatusHeader,
} from "../../../components/table/table-cells/order/fulfillment-status-cell"
import {
  PaymentStatusCell,
  PaymentStatusHeader,
} from "../../../components/table/table-cells/order/payment-status-cell"
import {
  TotalCell,
  TotalHeader,
} from "../../../components/table/table-cells/order/total-cell"
import { useStoreFeatures } from "../../api/store-features"

type EnrichedOrder = HttpTypes.AdminOrder & {
  stock_location?: { id: string; name: string } | null
  fulfillment_type?: "pickup" | "delivery" | null
  store_status?: {
    status: string
    display_name: string
    color: string
  } | null
  payment_mode?: "cod" | "online" | null
  item_count?: number
  delivery_slot?: {
    slot_key: string
    starts_at: string
    ends_at: string
    promise_type: string
    status: string
  } | null
}

const columnHelper = createColumnHelper<EnrichedOrder>()

const formatOrderDateTime = (raw: string | Date): { short: string; full: string } => {
  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    return { short: "-", full: "-" }
  }
  const now = new Date()
  const sameYear = date.getFullYear() === now.getFullYear()
  const short = isToday(date)
    ? `Today, ${format(date, "h:mm a")}`
    : sameYear
      ? format(date, "MMM d, h:mm a")
      : format(date, "MMM d, yyyy · h:mm a")
  const full = format(date, "PPpp")
  return { short, full }
}

const formatDeliverySlotBadge = (
  slot: NonNullable<EnrichedOrder["delivery_slot"]>
): string => {
  if (slot.promise_type === "within_12h") {
    return "Within 12h"
  }
  const start = new Date(slot.starts_at)
  const end = new Date(slot.ends_at)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "Scheduled"
  }
  const dayLabel = isToday(start)
    ? "Today"
    : isTomorrow(start)
      ? "Tomorrow"
      : format(start, "MMM d")
  return `${dayLabel}, ${format(start, "h:mm a")}–${format(end, "h:mm a")}`
}

type UseOrderTableColumnsProps = {
  exclude?: string[]
}

export const useOrderTableColumns = (props: UseOrderTableColumnsProps) => {
  const { exclude = [] } = props ?? {}
  const { isEnabled } = useStoreFeatures()
  const showDeliverySlots = isEnabled(StoreFeatureKey.DELIVERY_SLOTS)

  const columns = useMemo(
    () => [
      columnHelper.accessor("display_id", {
        header: () => <DisplayIdHeader />,
        cell: ({ getValue }) => {
          const id = getValue()
          return <DisplayIdCell displayId={id!} />
        },
      }),
      columnHelper.accessor("created_at", {
        header: () => <DateHeader />,
        cell: ({ getValue }) => {
          const { short, full } = formatOrderDateTime(getValue())
          return (
            <Tooltip content={full}>
              <span className="truncate text-ui-fg-subtle">{short}</span>
            </Tooltip>
          )
        },
      }),
      columnHelper.accessor("customer", {
        header: () => <CustomerHeader />,
        cell: ({ getValue }) => {
          const customer = getValue()
          return <CustomerCell customer={customer} />
        },
      }),
      columnHelper.display({
        id: "stock_location",
        header: () => <span className="truncate">Location</span>,
        cell: ({ row }) => {
          const loc = row.original.stock_location
          if (!loc?.name) {
            return <span className="text-ui-fg-muted">-</span>
          }
          return (
            <div className="flex items-center gap-1.5 overflow-hidden">
              <Buildings className="text-ui-fg-subtle size-3.5 shrink-0" />
              <span className="truncate" title={loc.name}>
                {loc.name}
              </span>
            </div>
          )
        },
      }),
      columnHelper.display({
        id: "store_status",
        header: () => <span className="truncate">Order status</span>,
        cell: ({ row }) => {
          const st = row.original.store_status
          if (!st) {
            return <span className="text-ui-fg-muted">-</span>
          }
          return (
            <div className="flex items-center gap-x-2 overflow-hidden">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: st.color || "#71717A" }}
              />
              <span className="truncate">{st.display_name}</span>
            </div>
          )
        },
      }),
      columnHelper.accessor("payment_status", {
        header: () => <PaymentStatusHeader />,
        cell: ({ getValue, row }) => {
          const status = getValue()
          const mode = row.original.payment_mode
          return (
            <div className="flex items-center gap-2 overflow-hidden">
              <PaymentStatusCell status={status} />
              {mode && (
                <Badge size="2xsmall" color={mode === "cod" ? "orange" : "blue"}>
                  {mode === "cod" ? "COD" : "Online"}
                </Badge>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor("fulfillment_status", {
        header: () => <FulfillmentStatusHeader />,
        cell: ({ getValue, row }) => {
          const status = getValue()
          const fulfillmentType = row.original.fulfillment_type
          const slot = showDeliverySlots ? row.original.delivery_slot : null

          return (
            <div className="flex flex-col justify-center gap-0.5 overflow-hidden py-1">
              <div className="flex items-center gap-1.5">
                <FulfillmentStatusCell status={status} />
                {fulfillmentType && (
                  <Badge size="2xsmall" color="grey">
                    {fulfillmentType === "pickup" ? "Pick-up" : "Delivery"}
                  </Badge>
                )}
              </div>
              {slot && (
                <div className="text-ui-fg-subtle flex items-center gap-1 text-[11px] leading-tight">
                  <Clock className="size-3 shrink-0" />
                  <span className="truncate">
                    {formatDeliverySlotBadge(slot)}
                  </span>
                </div>
              )}
            </div>
          )
        },
      }),
      columnHelper.accessor("total", {
        header: () => <TotalHeader />,
        cell: ({ getValue, row }) => {
          const isFullyRefunded = row.original.payment_status === "refunded"
          const total = !isFullyRefunded
            ? getValue()
            : row.original.payment_collections?.reduce(
                (acc, payCol) => acc + (payCol.refunded_amount ?? 0),
                0
              ) || 0
          const currencyCode = row.original.currency_code
          const itemCount = row.original.item_count

          return (
            <div className="flex flex-col items-end justify-center">
              <TotalCell
                currencyCode={currencyCode}
                total={total}
                className={
                  isFullyRefunded ? "text-ui-fg-muted line-through" : ""
                }
              />
              {typeof itemCount === "number" && itemCount > 0 && (
                <Text
                  size="xsmall"
                  className="text-ui-fg-muted leading-none"
                >
                  {itemCount} {itemCount === 1 ? "item" : "items"}
                </Text>
              )}
            </div>
          )
        },
      }),
    ],
    [showDeliverySlots]
  )

  const isAccessorColumnDef = (
    c: any
  ): c is ColumnDef<EnrichedOrder> & { accessorKey: string } => {
    return c.accessorKey !== undefined
  }

  const isDisplayColumnDef = (
    c: any
  ): c is ColumnDef<EnrichedOrder> & { id: string } => {
    return c.id !== undefined
  }

  const shouldExclude = <TDef extends ColumnDefBase<EnrichedOrder, any>>(
    c: TDef
  ) => {
    if (isAccessorColumnDef(c)) {
      return exclude.includes(c.accessorKey)
    } else if (isDisplayColumnDef(c)) {
      return exclude.includes(c.id)
    }

    return false
  }

  return columns.filter(
    (c) => !shouldExclude(c)
  ) as ColumnDef<HttpTypes.AdminOrder>[]
}
