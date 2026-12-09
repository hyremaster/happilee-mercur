import { MedusaError } from "@medusajs/framework/utils"

/**
 * Keeps database details out of API responses.
 *
 * Medusa turns Postgres constraint errors into client messages in two places:
 * `dbErrorMapper` (every write through the data layer) and the HTTP
 * `formatException` (raw SQL errors). Both name tables and columns and echo the
 * stored value, which can belong to another store. `toSafeError` replaces those
 * with plain messages before Medusa's error handler builds the response.
 *
 * The templates below are copied from @medusajs/utils 2.13.4
 * `dal/mikro-orm/db-error-mapper.js`; the tests fail if an upgrade changes them.
 */

const FIELD_LABELS: Record<string, string> = {
  sku: "SKU",
  handle: "handle",
  email: "email address",
  phone: "phone number",
  barcode: "barcode",
  ean: "EAN",
  upc: "UPC",
  code: "code",
  name: "name",
  title: "title",
  value: "value",
  external_id: "external ID",
  currency_code: "currency",
  country_code: "country",
  iso_2: "country",
}

const IGNORED_KEYS = new Set(["id", "deleted_at", "created_at", "updated_at"])

export const MISSING_RELATION_MESSAGE = "A related record was not found."
export const GENERIC_DUPLICATE_MESSAGE = "This value is already in use."
export const GENERIC_REQUIRED_MESSAGE = "A required value is missing."

const PG_CODE = /^[0-9A-Z]{5}$/
const MIKRO_ORM_DB_EXCEPTION =
  /(ConstraintViolation|Driver|InvalidFieldName|TableNotFound|NonUniqueFieldName|Syntax|Connection|Deadlock|LockWaitTimeout)Exception$/

// dbErrorMapper templates (Medusa 2.13.4)
const MAPPED_DUPLICATE = /^.+ with \w+: .*, already exists\.$/s
const MAPPED_DUPLICATE_KEYS = /(?:with |, )(\w+): /g
const MAPPED_NOT_NULL = /^Cannot set field '(\w+)' of .+ to null$/s
const MAPPED_MISSING_RELATION = /^You tried to set relationship .*, but such entity does not exist$/s
const UNKNOWN_COLUMN = /^column .* does not exist/s
const RAW_DUPLICATE_KEYS = /Key \(([^)]+)\)=/

type DatabaseErrorShape = {
  name?: unknown
  code?: unknown
  table?: unknown
  column?: unknown
  detail?: unknown
  constraint?: unknown
  severity?: unknown
  routine?: unknown
}

const asText = (value: unknown): string | undefined =>
  typeof value === "string" ? value : undefined

type MedusaErrorLike = { type: string; message: string }

/**
 * Several copies of @medusajs/utils are installed, so `instanceof MedusaError`
 * fails for errors thrown by Medusa's modules; use its own marker instead.
 */
const isMedusaErrorLike = (error: unknown): error is MedusaErrorLike =>
  !!error &&
  typeof error === "object" &&
  MedusaError.isMedusaError(error) &&
  typeof (error as { type?: unknown }).type === "string" &&
  typeof (error as { message?: unknown }).message === "string"

/** A Postgres (pg driver) or MikroORM database error that hasn't been mapped yet. */
export function isRawDatabaseError(error: unknown): boolean {
  if (!error || typeof error !== "object" || isMedusaErrorLike(error)) {
    return false
  }
  const e = error as DatabaseErrorShape
  const code = asText(e.code)
  if (
    code &&
    PG_CODE.test(code) &&
    [e.severity, e.routine, e.table, e.constraint].some((v) => typeof v === "string")
  ) {
    return true
  }
  const name = asText(e.name)
  return !!name && MIKRO_ORM_DB_EXCEPTION.test(name)
}

const labelFor = (keys: string[]): string | undefined => {
  for (const key of keys) {
    if (IGNORED_KEYS.has(key) || key.endsWith("_id")) {
      continue
    }
    const label = FIELD_LABELS[key]
    if (label) {
      return label
    }
  }
  return undefined
}

export function duplicateMessage(keys: string[]): string {
  const label = labelFor(keys)
  return label ? `This ${label} is already in use.` : GENERIC_DUPLICATE_MESSAGE
}

export function requiredMessage(column: string | undefined): string {
  const label = column ? labelFor([column]) : undefined
  return label ? `The ${label} is required.` : GENERIC_REQUIRED_MESSAGE
}

/** A plain error: Medusa's handler answers it with "An unknown error occurred." */
const hiddenError = () => new Error("Database error")

function fromRawDatabaseError(error: DatabaseErrorShape): unknown {
  switch (asText(error.code)) {
    case "23505": {
      const keys = RAW_DUPLICATE_KEYS.exec(asText(error.detail) ?? "")?.[1]
      return new MedusaError(
        MedusaError.Types.INVALID_DATA,
        duplicateMessage(keys ? keys.split(",").map((k) => k.trim()) : [])
      )
    }
    case "23503":
      return new MedusaError(MedusaError.Types.NOT_FOUND, MISSING_RELATION_MESSAGE)
    case "23502":
      return new MedusaError(MedusaError.Types.INVALID_DATA, requiredMessage(asText(error.column)))
    case "40001":
      // Medusa answers serialization failures with a fixed "conflict" message.
      return error
    default:
      return hiddenError()
  }
}

function fromMappedError(error: MedusaErrorLike): MedusaError | Error | null {
  if (error.type !== MedusaError.Types.INVALID_DATA && error.type !== MedusaError.Types.NOT_FOUND) {
    return null
  }
  const message = error.message
  if (MAPPED_DUPLICATE.test(message)) {
    const keys = [...message.matchAll(MAPPED_DUPLICATE_KEYS)].map((m) => m[1])
    return new MedusaError(MedusaError.Types.INVALID_DATA, duplicateMessage(keys))
  }
  const notNull = MAPPED_NOT_NULL.exec(message)
  if (notNull) {
    return new MedusaError(MedusaError.Types.INVALID_DATA, requiredMessage(notNull[1]))
  }
  if (MAPPED_MISSING_RELATION.test(message)) {
    return new MedusaError(MedusaError.Types.NOT_FOUND, MISSING_RELATION_MESSAGE)
  }
  if (UNKNOWN_COLUMN.test(message)) {
    return hiddenError()
  }
  return null
}

/**
 * The error to answer the client with. Returns the same object when there is
 * nothing to hide, so callers can tell whether anything was replaced.
 */
export function toSafeError(error: unknown): unknown {
  if (isRawDatabaseError(error)) {
    return fromRawDatabaseError(error as DatabaseErrorShape)
  }
  if (isMedusaErrorLike(error)) {
    return fromMappedError(error) ?? error
  }
  return error
}

const internalDetails = new WeakMap<object, string>()

/**
 * An error for the client with a fixed message, plus detail (an upstream
 * response, a network error) that only the server log sees.
 */
export function upstreamError(publicMessage: string, detail: unknown): MedusaError {
  const error = new MedusaError(MedusaError.Types.UNEXPECTED_STATE, publicMessage)
  const text = detail instanceof Error ? detail.message : String(detail)
  internalDetails.set(error, text)
  return error
}

export function internalDetailOf(error: unknown): string | undefined {
  return error && typeof error === "object" ? internalDetails.get(error) : undefined
}
