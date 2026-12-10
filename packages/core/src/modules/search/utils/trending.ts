import { normalizeSearchText } from "./text"

/** Days of picks the automatic trending list looks at. */
export const TRENDING_WINDOW_DAYS = 14
/** A pick's weight halves every this many days, so recent demand leads. */
export const TRENDING_HALF_LIFE_DAYS = 7
/** Different shoppers needed before a term can trend (one keen shopper can't). */
export const TRENDING_MIN_SHOPPERS = 3
/** Different days needed before a term can trend (no one-off spikes). */
export const TRENDING_MIN_DAYS = 2
/** Terms shown on the storefront. */
export const TRENDING_LIMIT = 8
/** Shoppers needed before a term is offered while typing. */
export const TYPEAHEAD_MIN_SHOPPERS = 2
/** Picks are kept this long, then pruned. */
export const TREND_SIGNAL_RETENTION_DAYS = 30
export const MAX_TRENDING_LABEL_WORDS = 4
export const MAX_TRENDING_LABEL_LENGTH = 40

/**
 * Searches that must never be shown to other shoppers as "trending" unless the
 * store pins them itself: sexual and reproductive health, mental health and
 * serious conditions. Each entry matches at the start of a word (so "contracept"
 * covers "contraceptive"), checked against the term and the picked product's
 * classes. Kept narrow on purpose: "aids" or "sti" would also hide hearing
 * aids or sticks.
 */
export const SENSITIVE_TRENDING_TERMS: readonly string[] = [
  // Sexual and reproductive health
  "condom",
  "durex",
  "manforce",
  "skore",
  "kamasutra",
  "moods",
  "lubricant",
  "lube",
  "contracept",
  "ipill",
  "i-pill",
  "unwanted",
  "emergency pill",
  "morning after",
  "pregnancy",
  "pregnancy test",
  "prega",
  "preganews",
  "ovulation",
  "sexual",
  "erectile",
  "viagra",
  "sildenafil",
  "tadalafil",
  "penegra",
  "premature ejaculation",
  "libido",
  "vaginal",
  "intimate wash",
  "std",
  "hiv",
  "syphilis",
  "gonorrh",
  "herpes",
  "genital",
  // Mental health
  "depression",
  "antidepress",
  "anxiety",
  "anxiolytic",
  "psychiatr",
  "antipsychotic",
  "schizophren",
  "bipolar",
  "sertraline",
  "escitalopram",
  "fluoxetine",
  "alprazolam",
  "clonazepam",
  "lorazepam",
  "diazepam",
  "zolpidem",
  "sleeping pill",
  "suicid",
  "addiction",
  "de-addiction",
  "nicotine",
  // Serious or stigmatised conditions
  "cancer",
  "oncology",
  "chemo",
  "tuberculosis",
  "hepatitis",
  "leprosy",
  "piles",
  "haemorrhoid",
  "hemorrhoid",
  "fissure",
  "incontinence",
  "adult diaper",
]

const WORD_SPLIT = /[^\p{L}\p{N}]+/u

/** Lower-case words of a text, without punctuation. */
function words(text: string): string[] {
  return normalizeSearchText(text).split(WORD_SPLIT).filter(Boolean)
}

/** True when the text, or any of the extra fields, mentions a sensitive term. */
export function isSensitiveTrendingTerm(label: string, related: string[] = []): boolean {
  const texts = [label, ...related].map((t) => ` ${words(t).join(" ")} `)
  return SENSITIVE_TRENDING_TERMS.some((term) => {
    const needle = ` ${words(term).join(" ")}`
    return texts.some((t) => t.includes(needle))
  })
}

/** Stable key for a trending term: case, spacing and punctuation folded. */
export function trendingTermKey(label: string): string {
  return words(label).join(" ").slice(0, MAX_TRENDING_LABEL_LENGTH)
}

/** Tidy a label for display: one space, sane length, no shouting. */
export function cleanTrendingLabel(label: string): string {
  const tokens = label
    .replace(/\s+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean)
    .slice(0, MAX_TRENDING_LABEL_WORDS)
  const allCaps = tokens.every((t) => t === t.toUpperCase())
  const tidy = tokens.map((t) =>
    allCaps && t.length > 3 && /\p{L}/u.test(t)
      ? t.charAt(0) + t.slice(1).toLowerCase()
      : t
  )
  return tidy.join(" ").slice(0, MAX_TRENDING_LABEL_LENGTH).trim()
}

/** One highlighted field of a search hit, as Typesense v29 returns it. */
export interface TrendingHighlight {
  field: string
  /** String fields: tokens of the document that matched. Array fields: one list per item. */
  matched_tokens?: unknown
}

/** Fields a label may come from, best first. Brand only when it's a linked brand. */
const LABEL_FIELDS = ["title", "brand", "composition", "category_names"] as const

/**
 * The clean term a pick counts toward: the product's own words that the search
 * matched, in the order they appear in the product text. "ebarclin" picked on
 * "Eberclin M Cream" gives "Eberclin"; "cetaph cream" on "Cetaphil Baby
 * Soothing Cream" gives "Cetaphil Cream". Returns null when nothing in the
 * product's visible text matched (for example a synonym-only hit).
 */
export function trendingLabelFromHighlights(
  highlights: TrendingHighlight[] | undefined,
  doc: { title?: unknown; brand?: unknown; brand_handle?: unknown; composition?: unknown; category_names?: unknown }
): string | null {
  for (const field of LABEL_FIELDS) {
    if (field === "brand" && !doc.brand_handle) {
      continue
    }
    const h = highlights?.find((x) => x.field === field)
    const matched = flattenTokens(h?.matched_tokens)
    if (!matched.length) {
      continue
    }
    const source = fieldText(doc[field], matched)
    if (!source) {
      continue
    }
    const wanted = new Set(matched.map((t) => normalizeSearchText(t)))
    const seen = new Set<string>()
    const picked: string[] = []
    for (const raw of source.split(/\s+/)) {
      const word = raw.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "")
      const key = normalizeSearchText(word)
      if (word && wanted.has(key) && !seen.has(key)) {
        seen.add(key)
        picked.push(word)
      }
    }
    const label = cleanTrendingLabel(picked.join(" "))
    if (label.length >= 2) {
      return label
    }
  }
  return null
}

function flattenTokens(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return []
  }
  return value
    .flatMap((v) => (Array.isArray(v) ? v : [v]))
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
}

/** The text of a field; for list fields, the item holding the matched words. */
function fieldText(value: unknown, matched: string[]): string | null {
  if (typeof value === "string") {
    return value
  }
  if (Array.isArray(value)) {
    const wanted = matched.map((t) => normalizeSearchText(t))
    const item = value.find(
      (v): v is string =>
        typeof v === "string" && words(v).some((w) => wanted.includes(w))
    )
    return item ?? null
  }
  return null
}

/** Weight of one shopper-day that is `ageDays` old. */
export function trendingDecay(ageDays: number): number {
  return Math.pow(0.5, Math.max(0, ageDays) / TRENDING_HALF_LIFE_DAYS)
}
