import {
  formatInventoryItemTitle,
  isDefaultVariantTitle,
  resolveVariantTitleForCreate,
  shouldAutoRenameInventoryItem,
} from "../inventory-item-naming"

describe("inventory-item-naming", () => {
  it("recognizes generic default variant titles", () => {
    expect(isDefaultVariantTitle("Default variant")).toBe(true)
    expect(isDefaultVariantTitle("  default  ")).toBe(true)
    expect(isDefaultVariantTitle("")).toBe(true)
    expect(isDefaultVariantTitle(null)).toBe(true)
    expect(isDefaultVariantTitle("500mg")).toBe(false)
  })

  it("replaces Default variant with product title for single-variant products only", () => {
    expect(resolveVariantTitleForCreate("OTC 1", "Default variant", 1)).toBe(
      "OTC 1"
    )
    expect(resolveVariantTitleForCreate("OTC 1", "Strip of 10", 1)).toBe(
      "Strip of 10"
    )
    expect(resolveVariantTitleForCreate("Paracetamol", "500mg", 2)).toBe(
      "500mg"
    )
  })

  it("formats inventory titles cleanly without duplication", () => {
    expect(formatInventoryItemTitle("OTC 1", "Default variant")).toBe("OTC 1")
    expect(formatInventoryItemTitle("OTC 1", "OTC 1")).toBe("OTC 1")
    expect(formatInventoryItemTitle("Paracetamol", "500mg")).toBe(
      "Paracetamol — 500mg"
    )
    expect(
      formatInventoryItemTitle("Paracetamol", "Paracetamol — 500mg")
    ).toBe("Paracetamol — 500mg")
  })

  it("auto-renames only uncustomized inventory titles", () => {
    expect(
      shouldAutoRenameInventoryItem("Default variant", "OTC 1", "Default variant")
    ).toBe(true)
    expect(shouldAutoRenameInventoryItem("OTC 1", "OTC 1", "OTC 1")).toBe(true)
    expect(
      shouldAutoRenameInventoryItem(
        "Paracetamol — 500mg",
        "Paracetamol",
        "500mg"
      )
    ).toBe(true)
    expect(shouldAutoRenameInventoryItem("500mg", "Paracetamol", "500mg")).toBe(
      true
    )
    expect(
      shouldAutoRenameInventoryItem(
        "Warehouse Bin A-12",
        "Paracetamol",
        "500mg"
      )
    ).toBe(false)
  })
})
