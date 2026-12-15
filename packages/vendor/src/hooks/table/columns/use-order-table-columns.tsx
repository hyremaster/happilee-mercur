import { Buildings, Clock } from "@medusajs/icons"
import { HttpTypes } from "@medusajs/types"
import { Badge, Tooltip, clx } from "@medusajs/ui"
import { StoreFeatureKey } from "@mercurjs/types"
import {
  ColumnDef,
  ColumnDefBase,
  createColumnHelper,
} from "@tanstack/react-table"
import { format, isToday, isTomorrow } from "date-fns"
import { useMemo } from "react"
import { useTranslation } from "react-i18next"

import {
  CustomerCell,
  CustomerHeader,
} from "../../../components/table/table-cells/order/customer-cell"
import { DisplayIdHeader } from "../../../components/table/table-cells/order/display-id-cell"
import { FulfillmentStatusHeader } from "../../../components/table/table-cells/order/fulfillment-status-cell"
import { PaymentStatusHeader } from "../../../components/table/table-cells/order/payment-status-cell"
import { TotalHeader } from "../../../components/table/table-cells/order/total-cell"
import { getStylizedAmount } from "../../../lib/money-amount-helpers"
import {
  getOrderFulfillmentStatus,
  getOrderPaymentStatus,
} from "../../../lib/order-helpers"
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

const STATUS_DOT_COLOR: Record<
  "green" | "red" | "blue" | "orange" | "grey" | "purple",
  string
> = {
  grey: "bg-ui-tag-neutral-icon",
  green: "bg-ui-tag-green-icon",
  red: "bg-ui-tag-red-icon",
  blue: "bg-ui-tag-blue-icon",
  orange: "bg-ui-tag-orange-icon",
  purple: "bg-ui-tag-purple-icon",
}

const formatOrderDateTime = (
  raw: string | Date
): { short: string; full: string } => {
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
      : format(date, "MMM d, yyyy")
  const full = format(date, "PPpp")
  return { short, full }
}

const formatCompactHour = (d: Date, includePeriod: boolean): string => {
  const hasMinutes = d.getMinutes() !== 0
  const pattern = hasMinutes
    ? includePeriod
      ? "h:mm a"
      : "h:mm"
    : includePeriod
      ? "h a"
      : "h"
  return format(d, pattern)
}

const formatDeliverySlotBadge = (
  slot: NonNullable<EnrichedOrder["delivery_slot"]>
): { short: string; full: string } => {
  if (slot.promise_type === "within_12h") {
    return { short: "Within 12h", full: "Delivery within 12 hours" }
  }
  const start = new Date(slot.starts_at)
  const end = new Date(slot.ends_at)
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return { short: "Scheduled", full: "Scheduled delivery slot" }
  }
  const dayLabel = isToday(start)
    ? "Today"
    : isTomorrow(start)
      ? "Tomorrow"
      : format(start, "MMM d")
  const samePeriod = format(start, "a") === format(end, "a")
  const range = `${formatCompactHour(start, !samePeriod)}–${formatCompactHour(end, true)}`
  const full = `${format(start, "MMM d, yyyy")} · ${format(start, "h:mm a")}–${format(end, "h:mm a")}`
  return { short: `${dayLabel}, ${range}`, full }
}

type UseOrderTableColumnsProps = {
  exclude?: string[]
}

export const useOrderTableColumns = (props: UseOrderTableColumnsProps) => {
  const { exclude = [] } = props ?? {}
  const { t } = useTranslation()
  const { isEnabled } = useStoreFeatures()
  const showDeliverySlots = isEnabled(StoreFeatureKey.DELIVERY_SLOTS)

  const columns = useMemo(
    () => [
      columnHelper.accessor("display_id", {
        header: () => <DisplayIdHeader />,
        cell: ({ getValue, row }) => {
          const id = getValue()
          const { short, full } = formatOrderDateTime(row.original.created_at)
          return (
            <div className="flex flex-col justify-center gap-0.5 py-2">
              <span className="txt-compact-small-plus text-ui-fg-base whitespace-nowrap">
                {id ? `#${id}` : "-"}
              </span>
              <Tooltip content={full}>
                <span className="txt-compact-xsmall text-ui-fg-subtle whitespace-nowrap">
                  {short}
                </span>
              </Tooltip>
            </div>
          )
        },
      }),
      columnHelper.accessor("customer", {
        header: () => <CustomerHeader />,
        cell: ({ getValue }) => {
          const customer = getValue()
          return (
            <div className="max-w-[180px] overflow-hidden">
              <CustomerCell customer={customer} />
            </div>
          )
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
            <div
              className="flex max-w-[185px] items-center gap-1.5 overflow-hidden"
              title={loc.name}
            >
              <Buildings className="text-ui-fg-subtle size-3.5 shrink-0" />
              <span className="txt-compact-small text-ui-fg-subtle truncate">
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
            <div className="flex items-center gap-x-2 whitespace-nowrap">
              <span
                className="size-2 shrink-0 rounded-full"
                style={{ backgroundColor: st.color || "#71717A" }}
              />
              <span className="txt-compact-small text-ui-fg-base">
                {st.display_name}
              </span>
            </div>
          )
        },
      }),
      columnHelper.accessor("payment_status", {
        header: () => <PaymentStatusHeader />,
        cell: ({ getValue, row }) => {
          const status = getValue()
          const { label, color } = getOrderPaymentStatus(t, status)
          const mode = row.original.payment_mode
          return (
            <div className="flex flex-col justify-center gap-1 py-2">
              <div className="flex items-center gap-x-2 whitespace-nowrap">
                <span
                  className={clx(
                    "size-2 shrink-0 rounded-sm shadow-[0px_0px_0px_1px_rgba(0,0,0,0.12)_inset]",
                    STATUS_DOT_COLOR[color]
                  )}
                />
                <span className="txt-compact-small text-ui-fg-subtle">
                  {label}
                </span>
              </div>
              {mode && (
                <Badge
                  size="2xsmall"
                  color={mode === "cod" ? "orange" : "blue"}
                  className="w-fit whitespace-nowrap"
                >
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
          const slotFmt = slot ? formatDeliverySlotBadge(slot) : null
          const statusInfo = status ? getOrderFulfillmentStatus(t, status) : null

          return (
            <div className="flex flex-col justify-center gap-1 py-2">
              <div className="flex items-center gap-x-2 whitespace-nowrap">
                {statusInfo ? (
                  <>
                    <span
                      className={clx(
                        "size-2 shrink-0 rounded-sm shadow-[0px_0px_0px_1px_rgba(0,0,0,0.12)_inset]",
                        STATUS_DOT_COLOR[statusInfo.color]
                      )}
                    />
                    <span className="txt-compact-small text-ui-fg-subtle">
                      {statusInfo.label}
                    </span>
                  </>
                ) : (
                  <span className="text-ui-fg-muted">-</span>
                )}
              </div>
              {(fulfillmentType || slotFmt) && (
                <div className="flex items-center gap-1.5 whitespace-nowrap">
                  {fulfillmentType && (
                    <Badge
                      size="2xsmall"
                      color="grey"
                      className="shrink-0 whitespace-nowrap"
                    >
                      {fulfillmentType === "pickup" ? "Pick-up" : "Delivery"}
                    </Badge>
                  )}
                  {slotFmt && (
                    <Tooltip content={slotFmt.full}>
                      <span className="text-ui-fg-subtle inline-flex items-center gap-1 text-[11px] leading-none whitespace-nowrap">
                        <Clock className="size-3 shrink-0" />
                        <span>{slotFmt.short}</span>
                      </span>
                    </Tooltip>
                  )}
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
          const formatted =
            typeof total === "number"
              ? getStylizedAmount(total, currencyCode)
              : "-"

          return (
            <div className="flex flex-col items-end justify-center gap-0.5 py-2 whitespace-nowrap">
              <span
                className={clx(
                  "txt-compact-small-plus tabular-nums",
                  isFullyRefunded
                    ? "text-ui-fg-muted line-through"
                    : "text-ui-fg-base"
                )}
              >
                {formatted}
              </span>
              {typeof itemCount === "number" && itemCount > 0 && (
                <span className="txt-compact-xsmall text-ui-fg-subtle leading-none">
                  {itemCount} {itemCount === 1 ? "item" : "items"}
                </span>
              )}
            </div>
          )
        },
      }),
    ],
    [showDeliverySlots, t]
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
