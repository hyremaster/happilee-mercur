/**
 * Refill cadence (refill-reminders plan §6.3): from a customer's purchases of
 * one chronic medicine, when the next refill is due. Pure; no data access.
 *
 * Dates are bill dates in India (`YYYY-MM-DD`).
 */

export type CadencePurchase = {
  phone_e164: string
  customer_code: string | null
  bill_date: string
  location_external_id: string
  item_external_id: string
  quantity: number
}

export type CadenceItem = {
  item_external_id: string
  /** Items with the same key count as one medicine. */
  group_key: string
  default_cycle_days: number | null
  /** How the item is dosed. Needed for an estimate from a single purchase. */
  dose_form?: DoseForm
}

/**
 * Turns a billed quantity into days of supply: doses bought divided by a
 * typical day's dose.
 */
export type DoseForm = {
  /** Doses in one billed unit: 1 loose tablet, 30 capsules in a pack, 300 units in a 3 mL insulin pen. */
  doses_per_unit: number
  /** A typical day's dose (1 tablet, 15 insulin units): "one a day" in the estimate. */
  daily_dose: number
  /** A billed quantity this large or larger counts loose doses, not packs. */
  loose_from?: number
  /** Most days one billed unit may be used once opened (insulin pens: 28). */
  max_days_per_unit?: number
}

/**
 * Reminders for a medicine bought once, when it has no default interval: the
 * supply is assumed to last `days_per_unit[0]` days per daily dose for the
 * first reminder and `days_per_unit[1]` for the second (0.5 and 1: as if a
 * double dose, then a single dose a day).
 */
export type SinglePurchaseEstimate = {
  days_per_unit: [number, number]
  /** Less than this many days of supply at a typical dose (a top-up, a bottle billed as one): no reminder. */
  min_quantity: number
  /** Reminders closer than this many days: one reminder only, as if one a day. */
  min_gap_days: number
}

export type CadenceSettings = {
  min_cycle_days: number
  max_cycle_days: number
  /** Purchases closer than this many days count as one refill. */
  merge_days?: number
  /** Unset: a medicine bought once needs an item default interval. */
  single_purchase?: SinglePurchaseEstimate
}

export type CadenceSchedule = {
  phone_e164: string
  /** The phone, or the customer code when one phone buys this medicine for several customers. */
  patient_key: string
  group_key: string
  item_external_ids: string[]
  last_location_external_id: string
  last_purchased_on: string
  last_quantity: number
  /** Refills in the latest run of purchases. */
  events: number
  cycle_days: number
  confidence: "repeat" | "default" | "estimated"
  next_due_on: string
  /**
   * Estimated only: the cycle for each reminder in turn. `cycle_days` and
   * `next_due_on` are for the first; see `estimatedStageCycle`.
   */
  stage_cycle_days?: number[]
}

const DAY_MS = 24 * 60 * 60 * 1000
/** Purchases closer than this many days to a refill's first purchase are part of that refill. */
export const MERGE_DAYS = 7
/** Days per unit may vary this much between refills and still be trusted. */
const RATE_SPREAD = 2.5
/**
 * An interval from the last quantity stays within this factor of the typical
 * gap: a small top-up or a change of pack size shouldn't move it far off.
 */
const GAP_FACTOR = 2

const toDay = (date: string) => Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS)
const fromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10)

export const addDaysTo = (date: string, days: number) => fromDay(toDay(date) + days)
export const daysBetween = (from: string, to: string) => toDay(to) - toDay(from)

const median = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

type Refill = { day: number; date: string; quantity: number; location: string; items: Set<string> }

/** Purchases closer than `mergeDays` to a refill's first purchase join it (quantities summed). */
const toRefills = (purchases: CadencePurchase[], mergeDays: number): Refill[] => {
  const refills: Refill[] = []
  for (const p of [...purchases].sort((a, b) => a.bill_date.localeCompare(b.bill_date))) {
    const day = toDay(p.bill_date)
    const current = refills[refills.length - 1]
    if (current && day - current.day < mergeDays) {
      current.quantity += p.quantity
      current.location = p.location_external_id
      current.items.add(p.item_external_id)
    } else {
      refills.push({
        day,
        date: p.bill_date,
        quantity: p.quantity,
        location: p.location_external_id,
        items: new Set([p.item_external_id]),
      })
    }
  }
  return refills
}

/** The latest run: a gap longer than `maxCycleDays` is a therapy break. */
const latestRun = (refills: Refill[], maxCycleDays: number): Refill[] => {
  let start = 0
  for (let i = 1; i < refills.length; i++) {
    if (refills[i].day - refills[i - 1].day > maxCycleDays) {
      start = i
    }
  }
  return refills.slice(start)
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Cycle length from a run of two or more refills. */
export function repeatCycleDays(run: { day: number; quantity: number }[], settings: CadenceSettings): number {
  const gaps = run.slice(1).map((refill, i) => refill.day - run[i].day)
  const quantities = run.slice(0, -1).map((refill) => refill.quantity)
  const typicalGap = median(gaps)
  let cycle = Math.round(typicalGap)
  if (quantities.every((q) => q > 0)) {
    // Days one billed unit lasted, per refill.
    const rates = gaps.map((gap, i) => gap / quantities[i])
    const spread = Math.max(...rates) / Math.min(...rates)
    if (Number.isFinite(spread) && spread <= RATE_SPREAD) {
      const byQuantity = run[run.length - 1].quantity * median(rates)
      cycle = Math.round(clamp(byQuantity, typicalGap / GAP_FACTOR, typicalGap * GAP_FACTOR))
    }
  }
  return clamp(cycle, settings.min_cycle_days, settings.max_cycle_days)
}

/** Days a billed quantity lasts at a typical daily dose, and the most days it may be used. */
export function supplyOf(quantity: number, form: DoseForm): { days: number; max_days: number } {
  const loose = form.loose_from !== undefined && quantity >= form.loose_from
  const doses = loose ? quantity : quantity * form.doses_per_unit
  const units = loose ? quantity / form.doses_per_unit : quantity
  return {
    days: doses / form.daily_dose,
    max_days: form.max_days_per_unit ? units * form.max_days_per_unit : Number.POSITIVE_INFINITY,
  }
}

/** Cycles for the reminders of a single purchase of `quantity` billed units (tablets when no form is given). */
export function estimateStageCycles(
  quantity: number,
  settings: CadenceSettings & { single_purchase: SinglePurchaseEstimate },
  form: DoseForm = { doses_per_unit: 1, daily_dose: 1 }
): number[] {
  const { days_per_unit, min_gap_days } = settings.single_purchase
  const supply = supplyOf(quantity, form)
  const cycleAt = (daysPerUnit: number) =>
    clamp(
      Math.round(Math.min(supply.days * daysPerUnit, supply.max_days)),
      settings.min_cycle_days,
      settings.max_cycle_days
    )
  const [first, second] = days_per_unit.map(cycleAt)
  return second - first >= min_gap_days ? [first, second] : [cycleAt(1)]
}

/** The dose form shared by every item of a refill, or null when one has none or they differ. */
const doseFormOf = (ids: Iterable<string>, itemInfo: Map<string, CadenceItem>): DoseForm | null => {
  const forms = [...ids].map((id) => itemInfo.get(id)?.dose_form)
  const [first] = forms
  if (!first || forms.some((f) => !f || JSON.stringify(f) !== JSON.stringify(first))) {
    return null
  }
  return first
}

/**
 * The cycle an estimated schedule is on: one stage per reminder already sent
 * for this purchase. A stage whose due date passed without a reminder (held
 * back, or from before estimates were turned on) is skipped.
 */
export function estimatedStageCycle(
  stages: number[],
  lastPurchasedOn: string,
  remindersSent: number,
  today: string
): number {
  let stage = Math.min(remindersSent, stages.length - 1)
  while (stage < stages.length - 1 && addDaysTo(lastPurchasedOn, stages[stage]) < today) {
    stage++
  }
  return stages[stage]
}

/**
 * Schedules for every phone and medicine in the purchases. Purchases of items
 * not in `items` are ignored. A medicine bought once gets a schedule only when
 * one of its items has a default interval, or, with `single_purchase`, when
 * its items have a dose form and it was enough for `min_quantity` days.
 */
export function computeCadence(
  purchases: CadencePurchase[],
  items: CadenceItem[],
  settings: CadenceSettings
): CadenceSchedule[] {
  const itemInfo = new Map(items.map((item) => [item.item_external_id, item]))
  const defaultCycle = new Map<string, number>()
  for (const item of items) {
    if (item.default_cycle_days && !defaultCycle.has(item.group_key)) {
      defaultCycle.set(item.group_key, item.default_cycle_days)
    }
  }

  // phone -> group -> purchases
  const byPhoneGroup = new Map<string, Map<string, CadencePurchase[]>>()
  for (const p of purchases) {
    const info = itemInfo.get(p.item_external_id)
    if (!info) {
      continue
    }
    const groups = byPhoneGroup.get(p.phone_e164) ?? new Map<string, CadencePurchase[]>()
    groups.set(info.group_key, [...(groups.get(info.group_key) ?? []), p])
    byPhoneGroup.set(p.phone_e164, groups)
  }

  const schedules: CadenceSchedule[] = []
  for (const [phone, groups] of byPhoneGroup) {
    for (const [groupKey, groupPurchases] of groups) {
      for (const [patientKey, patientPurchases] of splitByPatient(phone, groupPurchases)) {
        const run = latestRun(toRefills(patientPurchases, settings.merge_days ?? MERGE_DAYS), settings.max_cycle_days)
        const last = run[run.length - 1]
        let cycle: number
        let confidence: CadenceSchedule["confidence"]
        let stages: number[] | undefined
        const form = run.length < 2 && settings.single_purchase ? doseFormOf(last.items, itemInfo) : null
        if (run.length >= 2) {
          cycle = repeatCycleDays(run, settings)
          confidence = "repeat"
        } else if (defaultCycle.has(groupKey)) {
          cycle = defaultCycle.get(groupKey) as number
          confidence = "default"
        } else if (
          settings.single_purchase &&
          form &&
          supplyOf(last.quantity, form).days >= settings.single_purchase.min_quantity
        ) {
          stages = estimateStageCycles(last.quantity, { ...settings, single_purchase: settings.single_purchase }, form)
          cycle = stages[0]
          confidence = "estimated"
        } else {
          continue
        }
        schedules.push({
          phone_e164: phone,
          patient_key: patientKey,
          group_key: groupKey,
          item_external_ids: [...new Set(run.flatMap((refill) => [...refill.items]))].sort(),
          last_location_external_id: last.location,
          last_purchased_on: last.date,
          last_quantity: last.quantity,
          events: run.length,
          cycle_days: cycle,
          confidence,
          next_due_on: fromDay(last.day + cycle),
          ...(stages ? { stage_cycle_days: stages } : {}),
        })
      }
    }
  }
  return schedules
}

/**
 * One phone buying a medicine for several people (two or more customer
 * codes): split by code. Purchases without a code join the code seen most
 * recently before them (or the first code).
 */
function splitByPatient(phone: string, purchases: CadencePurchase[]): Map<string, CadencePurchase[]> {
  const codes = new Set(purchases.map((p) => p.customer_code).filter((c): c is string => !!c))
  if (codes.size < 2) {
    return new Map([[phone, purchases]])
  }
  const sorted = [...purchases].sort((a, b) => a.bill_date.localeCompare(b.bill_date))
  const firstCode = sorted.find((p) => p.customer_code)?.customer_code as string
  const split = new Map<string, CadencePurchase[]>()
  let lastCode = firstCode
  for (const p of sorted) {
    const code = p.customer_code || lastCode
    lastCode = code
    split.set(code, [...(split.get(code) ?? []), p])
  }
  return split
}
