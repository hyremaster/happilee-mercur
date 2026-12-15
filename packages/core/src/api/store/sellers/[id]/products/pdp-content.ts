export type RawAttributeValueRow = {
  id: string
  value?: string | null
  attribute?: {
    id: string
    name?: string | null
    handle?: string | null
    is_filterable?: boolean | null
  } | null
}

export type StorefrontProductAttribute = {
  id: string
  attribute_id: string
  name: string
  handle: string
  value: string
  is_filterable: boolean
}

export type StorefrontProductDetailRow = {
  label: string
  value: string
}

export type StorefrontProductSection = {
  title: string
  content: string
}

export type StorefrontPdpContent = {
  how_to_use: string | null
  safety_info: string | null
  benefits: string[]
  pack_size: string | null
  manufacturer: string | null
  min_shelf_life_months: number | null
  details: StorefrontProductDetailRow[]
  sections: StorefrontProductSection[]
}

function asNonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : null
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => asNonEmptyString(item))
    .filter((s): s is string => s !== null)
}

function asDetailRows(value: unknown): StorefrontProductDetailRow[] {
  if (!Array.isArray(value)) return []
  const rows: StorefrontProductDetailRow[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue
    const rec = entry as Record<string, unknown>
    const label = asNonEmptyString(rec.label)
    const val = asNonEmptyString(rec.value)
    if (label && val) {
      rows.push({ label, value: val })
    }
  }
  return rows
}

function asSections(value: unknown): StorefrontProductSection[] {
  if (!Array.isArray(value)) return []
  const sections: StorefrontProductSection[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue
    const rec = entry as Record<string, unknown>
    const title = asNonEmptyString(rec.title)
    const content = asNonEmptyString(rec.content)
    if (title && content) {
      sections.push({ title, content })
    }
  }
  return sections
}

function asPositiveInt(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : value
  if (typeof n !== "number" || !Number.isInteger(n) || n <= 0) {
    return null
  }
  return n
}

export function normalizeProductAttributes(
  rawValues: RawAttributeValueRow[] | null | undefined
): StorefrontProductAttribute[] {
  const out: StorefrontProductAttribute[] = []
  for (const row of rawValues ?? []) {
    const val = asNonEmptyString(row.value)
    const attr = row.attribute
    if (!val || !attr?.id) continue
    const name = asNonEmptyString(attr.name) ?? attr.handle ?? ""
    const handle = asNonEmptyString(attr.handle) ?? name.toLowerCase()
    if (!name) continue
    out.push({
      id: row.id,
      attribute_id: attr.id,
      name,
      handle,
      value: val,
      is_filterable: Boolean(attr.is_filterable),
    })
  }
  return out
}

function findAttributeValue(
  attributes: StorefrontProductAttribute[],
  keys: string[]
): string | null {
  const keySet = new Set(keys.map((k) => k.toLowerCase()))
  for (const attr of attributes) {
    const handleLower = attr.handle.toLowerCase()
    const nameLower = attr.name.toLowerCase()
    // Strip vendor_<id>_ prefix when matching vendor-created attributes
    const strippedHandle = handleLower.replace(/^vendor_[^_]+_/, "")
    if (
      keySet.has(handleLower) ||
      keySet.has(strippedHandle) ||
      keySet.has(nameLower)
    ) {
      return attr.value
    }
  }
  return null
}

/**
 * Extracts only customer-safe PDP content fields from `product.metadata` (plus
 * matching product attributes and `product.subtitle` fallback). Never exposes
 * ERP sync internals or arbitrary raw metadata keys.
 */
export function resolvePdpContent(
  metadata: Record<string, unknown> | null | undefined,
  options: {
    subtitle?: string | null
    attributes?: StorefrontProductAttribute[]
  } = {}
): StorefrontPdpContent {
  const meta = metadata && typeof metadata === "object" ? metadata : {}
  const nested =
    meta.pdp && typeof meta.pdp === "object" && !Array.isArray(meta.pdp)
      ? (meta.pdp as Record<string, unknown>)
      : {}
  const attrs = options.attributes ?? []

  const how_to_use =
    asNonEmptyString(nested.how_to_use) ??
    asNonEmptyString(meta.how_to_use) ??
    findAttributeValue(attrs, ["how_to_use", "how-to-use", "how to use", "directions"])

  const safety_info =
    asNonEmptyString(nested.safety_info) ??
    asNonEmptyString(meta.safety_info) ??
    asNonEmptyString(meta.safety_information) ??
    findAttributeValue(attrs, [
      "safety_info",
      "safety-info",
      "safety_information",
      "safety-information",
      "safety information",
    ])

  const benefits =
    asStringList(nested.benefits).length > 0
      ? asStringList(nested.benefits)
      : asStringList(meta.benefits).length > 0
        ? asStringList(meta.benefits)
        : asStringList(meta.highlights)

  const pack_size =
    asNonEmptyString(nested.pack_size) ??
    asNonEmptyString(meta.pack_size) ??
    findAttributeValue(attrs, ["pack_size", "pack-size", "pack size"]) ??
    asNonEmptyString(options.subtitle)

  const manufacturer =
    asNonEmptyString(nested.manufacturer) ??
    asNonEmptyString(meta.manufacturer) ??
    findAttributeValue(attrs, ["manufacturer", "marketed_by", "marketed by"])

  const min_shelf_life_months =
    asPositiveInt(nested.min_shelf_life_months) ??
    asPositiveInt(meta.min_shelf_life_months)

  const details =
    asDetailRows(nested.details).length > 0
      ? asDetailRows(nested.details)
      : asDetailRows(meta.details)

  const sections =
    asSections(nested.sections).length > 0
      ? asSections(nested.sections)
      : asSections(meta.sections)

  return {
    how_to_use,
    safety_info,
    benefits,
    pack_size,
    manufacturer,
    min_shelf_life_months,
    details,
    sections,
  }
}
