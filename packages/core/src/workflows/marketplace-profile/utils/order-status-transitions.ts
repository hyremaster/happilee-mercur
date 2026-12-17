import { MedusaError } from "@medusajs/framework/utils"
import {
  StoreOrderStatusType,
  TERMINAL_STORE_ORDER_STATUSES,
} from "@mercurjs/types"

type RankedStatus = { status: string; rank: number }

const isTerminal = (status: string): boolean =>
  TERMINAL_STORE_ORDER_STATUSES.includes(status as StoreOrderStatusType)

/**
 * Sequential-progression rule for a store's order statuses.
 *
 * Given the store's *active* statuses (rank-ordered) and the order's current
 * status, the only valid moves are:
 *   - advance to the immediate next active status by rank, and
 *   - `cancelled` (when cancelled is an active status).
 * Terminal statuses (`delivered`, `cancelled`) allow no further transition.
 */
/**
 * The status that doesn't apply to an order's method: pickup orders never go
 * "out for delivery", delivery orders are never "ready for pickup".
 */
const skippedFor = (method?: "delivery" | "pickup" | null): string | null =>
  method === "pickup"
    ? StoreOrderStatusType.OUT_FOR_DELIVERY
    : method === "delivery"
      ? StoreOrderStatusType.READY_FOR_PICKUP
      : null

/** Default rank of each status, for orders sitting on a status the store has since switched off. */
const DEFAULT_RANK: Record<string, number> = {
  [StoreOrderStatusType.ORDER_PLACED]: 0,
  [StoreOrderStatusType.CONFIRMED]: 1,
  [StoreOrderStatusType.PREPARING]: 2,
  [StoreOrderStatusType.READY_FOR_PICKUP]: 3,
  [StoreOrderStatusType.OUT_FOR_DELIVERY]: 4,
  [StoreOrderStatusType.DELIVERED]: 5,
  [StoreOrderStatusType.CANCELLED]: 6,
}

/** The store's active statuses this order moves through, in order. */
export function getStatusPath<T extends RankedStatus>(
  activeStatuses: T[],
  method?: "delivery" | "pickup" | null
): T[] {
  const skip = skippedFor(method)
  return [...activeStatuses]
    .sort((a, b) => a.rank - b.rank)
    .filter((s) => s.status !== StoreOrderStatusType.CANCELLED && s.status !== skip)
}

export function getAllowedNextStatuses(
  activeStatuses: RankedStatus[],
  current: string,
  method?: "delivery" | "pickup" | null
): StoreOrderStatusType[] {
  if (isTerminal(current)) {
    return []
  }

  const sequence = getStatusPath(activeStatuses, method)

  const allowed: StoreOrderStatusType[] = []

  const currentIdx = sequence.findIndex((s) => s.status === current)
  const currentRank =
    currentIdx >= 0
      ? sequence[currentIdx].rank
      : activeStatuses.find((s) => s.status === current)?.rank ?? DEFAULT_RANK[current] ?? -1
  // An order on a status that's switched off or skipped moves on to the next one that applies.
  const next =
    currentIdx >= 0 ? sequence[currentIdx + 1] : sequence.find((s) => s.rank > currentRank)
  if (next) {
    allowed.push(next.status as StoreOrderStatusType)
  }

  const cancellable = activeStatuses.some(
    (s) => s.status === StoreOrderStatusType.CANCELLED
  )
  if (cancellable) {
    allowed.push(StoreOrderStatusType.CANCELLED)
  }

  return allowed
}

/**
 * Throws MedusaError(NOT_ALLOWED) when `target` is not a valid next status for
 * `current` given the store's active status configuration.
 */
export function assertTransitionAllowed(
  activeStatuses: RankedStatus[],
  current: string,
  target: string,
  method?: "delivery" | "pickup" | null
): void {
  const allowed = getAllowedNextStatuses(activeStatuses, current, method)
  if (!allowed.includes(target as StoreOrderStatusType)) {
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Cannot change order status from "${current}" to "${target}". Allowed: ${
        allowed.length ? allowed.join(", ") : "none (terminal status)"
      }.`
    )
  }
}
