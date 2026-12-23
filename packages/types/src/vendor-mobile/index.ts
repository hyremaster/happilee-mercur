/** Orders by the groups the order list filters on (`status_group`). */
export interface OrderSummaryCounts {
  /** Every order, cancelled ones included. */
  total: number
  pending: number
  in_progress: number
  completed: number
  canceled: number
}

export interface VendorOrderSummaryResponse {
  order_summary: {
    /** Orders placed today. */
    today: OrderSummaryCounts
    all_time: OrderSummaryCounts
    /** When today began (UTC), in `timezone`. */
    today_starts_at: string
    timezone: string
  }
}

export interface VendorMobileProfile {
  id: string
  /** Null when the person has not entered one. */
  name: string | null
  email: string
  /** Name of their role in this store. */
  role: string | null
  is_owner: boolean
  store: {
    id: string
    name: string
    /** The registered business name; null until filled in the store settings. */
    organisation_name: string | null
    email: string
    phone: string | null
    logo: string | null
  }
  /** False when the person is limited to the branches listed. */
  all_branches: boolean
  branches: { id: string; name: string }[]
}

export interface VendorMobileProfileResponse {
  profile: VendorMobileProfile
}
