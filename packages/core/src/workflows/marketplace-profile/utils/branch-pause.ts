export type BranchPauseFields = {
  orders_paused?: boolean | null
  orders_paused_until?: Date | string | null
}

/**
 * Whether a branch has new online orders paused right now. A pause with no
 * end lasts until the vendor resumes it; one with an end expires by itself.
 */
export function isBranchPaused(
  detail: BranchPauseFields | null | undefined,
  now: Date = new Date()
): boolean {
  if (!detail?.orders_paused) {
    return false
  }
  if (!detail.orders_paused_until) {
    return true
  }
  const until = new Date(detail.orders_paused_until)
  return Number.isNaN(until.getTime()) ? true : until.getTime() > now.getTime()
}

/** The pause as the vendor API returns it: expired pauses read as not paused. */
export function serializeBranchPause(
  detail: BranchPauseFields | null | undefined,
  now: Date = new Date()
): { orders_paused: boolean; orders_paused_until: string | null } {
  const paused = isBranchPaused(detail, now)
  const until = paused && detail?.orders_paused_until ? new Date(detail.orders_paused_until) : null
  return {
    orders_paused: paused,
    orders_paused_until: until ? until.toISOString() : null,
  }
}
