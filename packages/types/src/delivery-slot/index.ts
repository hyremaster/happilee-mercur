export enum DeliverySlotType {
  STANDARD = "standard",
  EXPRESS = "express",
}

export enum DeliverySlotPromiseType {
  SLOT = "slot",
  WITHIN_12H = "within_12h",
}

export enum DeliverySlotBookingStatus {
  BOOKED = "booked",
  RELEASED = "released",
}

export type SlotUnavailableReason = "full" | "past_cutoff" | "closed"

/**
 * One scheduled delivery window in local branch time (`HH:mm`).
 * Used both on recurring weekday templates and inside `SlotOverride.windows`.
 */
export interface SlotWindowDefinition {
  start_time: string
  end_time: string
  cutoff_minutes: number
  capacity: number
  type: DeliverySlotType
}

export interface SlotTemplateDTO {
  id: string
  stock_location_id: string
  weekday: number
  start_time: string
  end_time: string
  cutoff_minutes: number
  capacity: number
  type: DeliverySlotType
  is_active: boolean
  created_at: Date | string
  updated_at: Date | string
}

export interface SlotOverrideDTO {
  id: string
  stock_location_id: string
  /** Local calendar date (`YYYY-MM-DD`). */
  date: string
  is_closed: boolean
  capacity_override: number | null
  windows: SlotWindowDefinition[] | null
  created_at: Date | string
  updated_at: Date | string
}

export interface SlotHoldDTO {
  id: string
  slot_key: string
  stock_location_id: string
  cart_id: string
  starts_at: Date | string | null
  ends_at: Date | string | null
  promise_type: DeliverySlotPromiseType
  expires_at: Date | string
  created_at: Date | string
  updated_at: Date | string
}

export interface SlotBookingDTO {
  id: string
  slot_key: string
  order_id: string
  stock_location_id: string
  starts_at: Date | string
  ends_at: Date | string
  promise_type: DeliverySlotPromiseType
  status: DeliverySlotBookingStatus
  created_at: Date | string
  updated_at: Date | string
}

export interface SlotCapacitySnapshot {
  slot_key: string
  capacity: number
  booked: number
  active_holds: number
  remaining: number
}

export interface EvaluatedDeliverySlot extends SlotCapacitySnapshot {
  stock_location_id: string
  date: string
  start_time: string
  end_time: string
  type: DeliverySlotType
  starts_at: Date
  ends_at: Date
  cutoff_at: Date
  available: boolean
  reason?: SlotUnavailableReason
}

export interface DeliveryDistanceTier {
  up_to_km: number
  amount: number
}

export interface DeliverySlotSurchargeMap {
  express?: number
  within_12h?: number
}

export interface DeliveryChargeRuleDTO {
  id: string
  seller_id: string
  base_amount: number
  distance_tiers: DeliveryDistanceTier[]
  free_above_subtotal: number | null
  slot_type_surcharge: DeliverySlotSurchargeMap
  is_active: boolean
  created_at: Date | string
  updated_at: Date | string
}

export interface DeliveryChargeCalculationResult {
  amount: number
  base_amount: number
  distance_amount: number
  surcharge_amount: number
  is_free_delivery: boolean
  free_delivery_remaining: number | null
}
