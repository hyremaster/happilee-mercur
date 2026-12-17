/**
 * Pure text helpers for per-store search behaviour. Everything here works on
 * one store's own data, so no store's rules can reach another store.
 */

/** Lower-case, trim and collapse whitespace. Used for queries and rule terms. */
export function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim()
}

/** Normalised, de-duplicated, non-empty terms in first-seen order. */
export function normalizeTerms(terms: string[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const term of terms) {
    const t = normalizeSearchText(term)
    if (t && !seen.has(t)) {
      seen.add(t)
      out.push(t)
    }
  }
  return out
}

export interface SynonymGroup {
  /** One-way synonym: searching `root` also finds products matching `terms`. */
  root?: string | null
  terms: string[]
}

/**
 * Tokenise product text the way a shopper would type it: split on anything
 * that isn't a letter or digit, so "Dolo-650" and "Vit. C" match "dolo 650"
 * and "vit c".
 */
function toPaddedTokenText(texts: string[]): string {
  const joined = texts
    .map((t) => normalizeSearchText(t).replace(/[^\p{L}\p{N}]+/gu, " "))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim()
  return ` ${joined} `
}

function phraseOf(term: string): string {
  return normalizeSearchText(term).replace(/[^\p{L}\p{N}]+/gu, " ").trim()
}

function containsPhrase(padded: string, term: string): boolean {
  const phrase = phraseOf(term)
  return phrase.length > 0 && padded.includes(` ${phrase} `)
}

/**
 * Synonym terms to add to a product document so that searching any term of a
 * group finds the product, matching Typesense's synonym semantics:
 * - multi-way: a product containing any term gets every other term;
 * - one-way (`root`): a product containing any of `terms` gets `root`.
 * Terms already present in the product text are not repeated.
 */
export function computeSynonymTerms(
  productTexts: string[],
  groups: SynonymGroup[]
): string[] {
  if (!groups.length) {
    return []
  }
  const padded = toPaddedTokenText(productTexts)
  const out = new Set<string>()

  for (const group of groups) {
    const terms = normalizeTerms(group.terms)
    const root = group.root ? normalizeSearchText(group.root) : ""

    if (root) {
      if (terms.some((t) => containsPhrase(padded, t)) && !containsPhrase(padded, root)) {
        out.add(root)
      }
      continue
    }

    if (terms.length < 2 || !terms.some((t) => containsPhrase(padded, t))) {
      continue
    }
    for (const t of terms) {
      if (!containsPhrase(padded, t)) {
        out.add(t)
      }
    }
  }

  return [...out]
}

export interface CurationRule {
  query: string
  match_type: "exact" | "contains"
  pinned_product_ids: string[]
  hidden_product_ids: string[]
}

/**
 * Apply a store's pin/hide rules to one query. `exact` needs the whole query
 * to equal the rule; `contains` needs the rule's words to appear as whole words.
 * Pins keep rule order then list order; an id is never both pinned and hidden.
 */
/** Whether a pin/hide rule applies to this search, as the storefront decides it. */
export function curationRuleApplies(
  query: string,
  rule: Pick<CurationRule, "query" | "match_type">
): boolean {
  const q = phraseOf(query)
  const r = phraseOf(rule.query)
  if (!q || !r) return false
  return rule.match_type === "contains" ? ` ${q} `.includes(` ${r} `) : q === r
}

export function resolveCuration(
  query: string,
  rules: CurationRule[]
): { pinned: string[]; hidden: string[] } {
  const q = phraseOf(query)
  if (!q) {
    return { pinned: [], hidden: [] }
  }
  const paddedQ = ` ${q} `
  const pinned: string[] = []
  const hidden = new Set<string>()

  for (const rule of rules) {
    const r = phraseOf(rule.query)
    if (!r) continue
    const matches = rule.match_type === "contains" ? paddedQ.includes(` ${r} `) : q === r
    if (!matches) continue
    for (const id of rule.pinned_product_ids) {
      if (!pinned.includes(id)) pinned.push(id)
    }
    for (const id of rule.hidden_product_ids) {
      hidden.add(id)
    }
  }

  return {
    pinned: pinned.filter((id) => !hidden.has(id)),
    hidden: [...hidden],
  }
}

/** Optimal string alignment distance (Levenshtein plus adjacent transpositions). */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0
  if (Math.abs(a.length - b.length) > max) return max + 1
  const rows = a.length + 1
  const cols = b.length + 1
  const d: number[][] = Array.from({ length: rows }, () => new Array<number>(cols).fill(0))
  for (let i = 0; i < rows; i++) d[i][0] = i
  for (let j = 0; j < cols; j++) d[0][j] = j
  for (let i = 1; i < rows; i++) {
    let rowMin = Infinity
    for (let j = 1; j < cols; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let v = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        v = Math.min(v, d[i - 2][j - 2] + 1)
      }
      d[i][j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > max) return max + 1
  }
  return d[rows - 1][cols - 1]
}

/**
 * Closest earlier successful query from the same store, for "did you mean".
 * Allows 1 edit for queries of 4–7 characters and 2 edits for longer ones.
 */
export function pickDidYouMean(
  query: string,
  candidates: { query: string; count: number }[]
): string | null {
  const q = normalizeSearchText(query)
  if (q.length < 4) {
    return null
  }
  const maxEdits = q.length >= 8 ? 2 : 1
  let best: { query: string; distance: number; count: number } | null = null
  for (const c of candidates) {
    const cand = normalizeSearchText(c.query)
    if (!cand || cand === q) continue
    const distance = editDistance(q, cand, maxEdits)
    if (distance > maxEdits) continue
    if (
      !best ||
      distance < best.distance ||
      (distance === best.distance && c.count > best.count)
    ) {
      best = { query: cand, distance, count: c.count }
    }
  }
  return best?.query ?? null
}
