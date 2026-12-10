import { IEventBusModuleService, ILockingModule, MedusaContainer } from "@medusajs/framework/types"
import { MedusaError, Modules } from "@medusajs/framework/utils"
import { SearchEvents } from "@mercurjs/types"

export const MAX_SYNONYMS_PER_STORE = 500
export const MAX_OVERRIDES_PER_STORE = 200
export const MAX_TRENDING_TERMS_PER_STORE = 100
/** Manual store re-index: once per this many seconds per store. */
export const REINDEX_COOLDOWN_SECONDS = 300

export const toStringList = (raw: unknown): string[] => {
  const arr = Array.isArray(raw)
    ? raw
    : raw && typeof raw === "object" && Array.isArray((raw as { values?: unknown }).values)
      ? (raw as { values: unknown[] }).values
      : []
  return arr.filter((v): v is string => typeof v === "string")
}

/** Queue a background rebuild of one store's search documents. */
export async function requestSellerReindex(
  scope: MedusaContainer,
  sellerId: string
): Promise<void> {
  await scope
    .resolve<IEventBusModuleService>(Modules.EVENT_BUS)
    .emit({ name: SearchEvents.SELLER_REINDEX_REQUESTED, data: { seller_id: sellerId } })
}

/**
 * Claim a cooldown slot (a lock that is never released and simply expires).
 * Returns false if the slot is taken.
 */
export async function claimCooldown(
  scope: MedusaContainer,
  key: string,
  seconds: number
): Promise<boolean> {
  const locking = scope.resolve<ILockingModule>(Modules.LOCKING)
  try {
    await locking.acquire(key, { ownerId: `${key}:${Date.now()}`, expire: seconds })
    return true
  } catch {
    return false
  }
}

const isUniqueViolation = (err: unknown): boolean => {
  const e = err as { code?: unknown; message?: unknown } | null
  return (
    e?.code === "23505" ||
    (typeof e?.message === "string" && /duplicate key|unique constraint/i.test(e.message))
  )
}

/** Run a create/update; a concurrent duplicate becomes a 409 instead of a 500. */
export async function withConflictAsHttp<T>(fn: () => Promise<T>, what: string): Promise<T> {
  try {
    return await fn()
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new MedusaError(
        MedusaError.Types.CONFLICT,
        `${what} was saved by someone else at the same time. Reload and try again.`
      )
    }
    throw err
  }
}
