/** How a phone typed at a POS counter reads after normalisation. */
export enum PhoneStatus {
  /** A mobile number we can message, kept as E.164. */
  VALID = "valid",
  /** Something was typed, but it isn't a mobile (landline, place name, digits). */
  INVALID = "invalid",
  BLANK = "blank",
}

export type NormalizedPhone = {
  status: PhoneStatus
  /** E.164 (`+919000000000`) only when `status` is `valid`. */
  e164: string | null
}

/**
 * Normalise a phone typed at a POS counter. Only Indian mobiles are accepted
 * today (`country` is the extension point): separators are dropped, then a
 * `+91` / `0091` prefix, a bare `91` on a 12-digit number or a trunk `0` on an
 * 11-digit number. The rest must be 10 digits starting 6-9. Landlines (e.g.
 * `0471…` with 8-digit subscriber numbers), place names and short codes are
 * `invalid`. The raw text is never returned.
 */
export function normalizeMobile(raw: unknown, country: "IN" = "IN"): NormalizedPhone {
  const text = raw === null || raw === undefined ? "" : String(raw).trim()
  if (!text) {
    return { status: PhoneStatus.BLANK, e164: null }
  }
  if (country !== "IN" || /[^\d\s+\-.()/]/.test(text)) {
    return { status: PhoneStatus.INVALID, e164: null }
  }

  let digits = text.replace(/[\s\-.()/]/g, "")
  if (digits.startsWith("+")) {
    digits = digits.slice(1)
    if (!digits.startsWith("91")) {
      return { status: PhoneStatus.INVALID, e164: null }
    }
    digits = digits.slice(2)
  } else if (digits.startsWith("0091") && digits.length === 14) {
    digits = digits.slice(4)
  } else if (digits.startsWith("91") && digits.length === 12) {
    digits = digits.slice(2)
  } else if (digits.startsWith("0") && digits.length === 11) {
    digits = digits.slice(1)
  }

  return /^[6-9]\d{9}$/.test(digits)
    ? { status: PhoneStatus.VALID, e164: `+91${digits}` }
    : { status: PhoneStatus.INVALID, e164: null }
}
