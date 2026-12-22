import { describe, expect, test } from "bun:test"

import { shouldSearchArea } from "../search-areas"

describe("global search requests", () => {
  test("sends nothing until something is typed", () => {
    expect(shouldSearchArea(undefined, "all", "order")).toBe(false)
    expect(shouldSearchArea("", "all", "order")).toBe(false)
    expect(shouldSearchArea("  ", "order", "order")).toBe(false)
  })

  test("searches every area, or only the chosen one", () => {
    expect(shouldSearchArea("rash", "all", "product")).toBe(true)
    expect(shouldSearchArea("rash", "product", "product")).toBe(true)
    expect(shouldSearchArea("rash", "product", "order")).toBe(false)
  })
})
