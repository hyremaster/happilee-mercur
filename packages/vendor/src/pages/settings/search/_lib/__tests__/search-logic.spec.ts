import { describe, expect, test } from "bun:test"

import {
  addWord,
  isEmptyRule,
  movePin,
  percentChange,
  readIgnored,
  ruleLimitError,
  ruleNameFor,
  sharePercent,
  synonymKeyFor,
  toggleHide,
  togglePin,
  writeIgnored,
} from "../search-logic"

const KEY_PATTERN = /^[a-zA-Z0-9_-]+$/

describe("figures", () => {
  test("percent change needs an earlier figure", () => {
    expect(percentChange(110, 100)).toBe(10)
    expect(percentChange(90, 120)).toBe(-25)
    expect(percentChange(5, 0)).toBeNull()
  })

  test("share is a percentage with one decimal", () => {
    expect(sharePercent(4, 14)).toBe(28.6)
    expect(sharePercent(0, 0)).toBe(0)
  })
})

describe("stored names", () => {
  test("a search always gives the same valid rule name", () => {
    expect(ruleNameFor("Paracetamol 500")).toBe("search-paracetamol-500")
    expect(ruleNameFor("paracetamol 500")).toBe(ruleNameFor("Paracetamol 500"))
    const malayalam = ruleNameFor("പനി മരുന്ന്")
    expect(malayalam).toMatch(KEY_PATTERN)
    expect(malayalam.length).toBeLessThanOrEqual(80)
  })

  test("synonym keys are valid, stable and differ for different words", () => {
    const a = synonymKeyFor(["face wash", "facewash"], null)
    expect(a).toMatch(KEY_PATTERN)
    expect(a.length).toBeLessThanOrEqual(80)
    expect(synonymKeyFor(["face wash", "facewash"], null)).toBe(a)
    expect(synonymKeyFor(["face wash", "cleanser"], null)).not.toBe(a)
    expect(synonymKeyFor(["thermometer"], "thermometr")).toMatch(/^thermometr-thermometer-/)
  })

  test("words are trimmed, lower-cased and not repeated", () => {
    expect(addWord(["tab"], "  Tablet ")).toEqual(["tab", "tablet"])
    expect(addWord(["tab"], "TAB")).toEqual(["tab"])
    expect(addWord([], "   ")).toEqual([])
  })
})

describe("pin and hide", () => {
  const rule = { pinned: ["a", "b"], hidden: ["c"] }

  test("pinning a hidden product shows it again, hiding a pinned one unpins it", () => {
    expect(togglePin(rule, "c")).toEqual({ pinned: ["a", "b", "c"], hidden: [] })
    expect(toggleHide(rule, "a")).toEqual({ pinned: ["b"], hidden: ["c", "a"] })
    expect(togglePin(rule, "a")).toEqual({ pinned: ["b"], hidden: ["c"] })
    expect(toggleHide(rule, "c")).toEqual({ pinned: ["a", "b"], hidden: [] })
  })

  test("pins move within the list only", () => {
    expect(movePin(rule, "b", -1).pinned).toEqual(["b", "a"])
    expect(movePin(rule, "a", -1)).toBe(rule)
    expect(movePin(rule, "x", 1)).toBe(rule)
  })

  test("limits and empty rules", () => {
    expect(ruleLimitError({ pinned: Array.from({ length: 21 }, (_, i) => `p${i}`), hidden: [] })).toBe("tooManyPinned")
    expect(ruleLimitError(rule)).toBeNull()
    expect(isEmptyRule({ pinned: [], hidden: [] })).toBe(true)
  })
})

describe("ignored searches", () => {
  test("are remembered, and storage problems are ignored", () => {
    const data = new Map<string, string>()
    const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) }
    expect(readIgnored(store)).toEqual([])
    writeIgnored(store, ["facewash"])
    expect(readIgnored(store)).toEqual(["facewash"])
    const broken = {
      getItem: () => {
        throw new Error("blocked")
      },
      setItem: () => {
        throw new Error("blocked")
      },
    }
    expect(readIgnored(broken)).toEqual([])
    expect(() => writeIgnored(broken, ["x"])).not.toThrow()
  })
})
