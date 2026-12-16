/** Rounded percentage change, or null when there is nothing to compare with. */
export function percentChange(now: number, before: number): number | null {
  if (before <= 0) return null
  return Math.round(((now - before) / before) * 100)
}

/** Share of `part` in `whole`, as a percentage with one decimal. */
export function sharePercent(part: number, whole: number): number {
  if (whole <= 0) return 0
  return Math.round((part / whole) * 1000) / 10
}

/** A short stable hash, so words in any script still give a valid key. */
function hash(text: string): string {
  let h = 5381
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0
  return h.toString(36)
}

const slug = (text: string, max: number) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "")

/**
 * The stored name of the pin/hide rule for a search. Vendors never see it;
 * the same search always gives the same name, so saving again updates it.
 */
export function ruleNameFor(query: string): string {
  const base = slug(query.trim(), 60)
  return base ? `search-${base}` : `search-${hash(query.trim().toLowerCase())}`
}

/** The stored key of a synonym group, made from its words. */
export function synonymKeyFor(words: string[], root: string | null): string {
  const all = [root ?? "", ...words].map((w) => w.trim().toLowerCase()).filter(Boolean)
  const base = slug(all.slice(0, 3).join(" "), 60)
  return `${base || "words"}-${hash(all.join("|"))}`
}

/** Words typed by the vendor: trimmed, lower case, no duplicates. */
export function addWord(words: string[], raw: string): string[] {
  const word = raw.trim().toLowerCase().replace(/\s+/g, " ")
  if (!word || words.includes(word)) return words
  return [...words, word]
}

export type RuleProducts = { pinned: string[]; hidden: string[] }

export const PIN_LIMIT = 20
export const HIDE_LIMIT = 50

/** Pin or unpin a product; pinning a hidden product shows it again. */
export function togglePin(rule: RuleProducts, id: string): RuleProducts {
  if (rule.pinned.includes(id)) return { ...rule, pinned: rule.pinned.filter((x) => x !== id) }
  return { pinned: [...rule.pinned, id], hidden: rule.hidden.filter((x) => x !== id) }
}

/** Hide or show a product; hiding a pinned product unpins it. */
export function toggleHide(rule: RuleProducts, id: string): RuleProducts {
  if (rule.hidden.includes(id)) return { ...rule, hidden: rule.hidden.filter((x) => x !== id) }
  return { pinned: rule.pinned.filter((x) => x !== id), hidden: [...rule.hidden, id] }
}

export function movePin(rule: RuleProducts, id: string, delta: -1 | 1): RuleProducts {
  const at = rule.pinned.indexOf(id)
  const to = at + delta
  if (at < 0 || to < 0 || to >= rule.pinned.length) return rule
  const pinned = [...rule.pinned]
  pinned.splice(at, 1)
  pinned.splice(to, 0, id)
  return { ...rule, pinned }
}

export type RuleLimitError = "tooManyPinned" | "tooManyHidden"

export function ruleLimitError(rule: RuleProducts): RuleLimitError | null {
  if (rule.pinned.length > PIN_LIMIT) return "tooManyPinned"
  if (rule.hidden.length > HIDE_LIMIT) return "tooManyHidden"
  return null
}

/** Whether the rule still does anything; an empty rule is deleted instead of saved. */
export const isEmptyRule = (rule: RuleProducts) => rule.pinned.length === 0 && rule.hidden.length === 0

/** Searches with no results that the vendor chose to ignore, remembered in this browser. */
const IGNORED_KEY = "mercur.search.ignored-nohits"

type KeyValueStore = Pick<Storage, "getItem" | "setItem">

export function readIgnored(store: KeyValueStore | undefined): string[] {
  try {
    const raw = store?.getItem(IGNORED_KEY)
    const list: unknown = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string") : []
  } catch {
    return []
  }
}

export function writeIgnored(store: KeyValueStore | undefined, terms: string[]): void {
  try {
    store?.setItem(IGNORED_KEY, JSON.stringify(terms.slice(-200)))
  } catch {
    // Storage unavailable: the list still works for this visit.
  }
}
