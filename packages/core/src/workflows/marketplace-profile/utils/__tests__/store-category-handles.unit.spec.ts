import {
  applyPublicCategoryHandlesToProducts,
  sellerCategoryPrefix,
  toInternalCategoryHandle,
  toPublicCategoryHandle,
  toPublicCategoryUrl,
} from "../store-category-handles"

const SELLER_ID = "sel_01M6EFTSS2TBZ5BPA8Q4F8984E"

describe("store-category-handles", () => {
  test("derives deterministic 8-char lowercase prefix from seller id", () => {
    expect(sellerCategoryPrefix(SELLER_ID)).toBe("q4f8984e")
  })

  test("strips seller prefix from public category handles", () => {
    expect(toPublicCategoryHandle(SELLER_ID, "q4f8984e-beauty-cosmetics")).toBe(
      "beauty-cosmetics"
    )
    expect(toPublicCategoryHandle(SELLER_ID, "beauty-cosmetics")).toBe(
      "beauty-cosmetics"
    )
    expect(toPublicCategoryHandle(SELLER_ID, "other123-beauty")).toBe(
      "other123-beauty"
    )
    expect(toPublicCategoryHandle(SELLER_ID, null)).toBeNull()
  })

  test("builds internal category handle idempotently without double-prefixing", () => {
    expect(toInternalCategoryHandle(SELLER_ID, "beauty-cosmetics")).toBe(
      "q4f8984e-beauty-cosmetics"
    )
    expect(
      toInternalCategoryHandle(SELLER_ID, "q4f8984e-beauty-cosmetics")
    ).toBe("q4f8984e-beauty-cosmetics")
    expect(toInternalCategoryHandle(SELLER_ID, undefined, "Skin & Hair")).toBe(
      "q4f8984e-skin-hair"
    )
  })

  test("rewrites legacy /c/<prefix>-... URLs while preserving query strings", () => {
    expect(toPublicCategoryUrl(SELLER_ID, "/c/q4f8984e-beauty-cosmetics")).toBe(
      "/c/beauty-cosmetics"
    )
    expect(
      toPublicCategoryUrl(
        SELLER_ID,
        "/c/q4f8984e-nutrition-supplements/q4f8984e-protein?sort=price"
      )
    ).toBe("/c/nutrition-supplements/protein?sort=price")
    expect(toPublicCategoryUrl(SELLER_ID, "/brand/cetaphil")).toBe(
      "/brand/cetaphil"
    )
  })

  test("strips prefixes on product categories and parent categories in place", () => {
    const products = [
      {
        categories: [
          {
            handle: "q4f8984e-protein",
            parent_category: { handle: "q4f8984e-nutrition-supplements" },
          },
        ],
      },
    ]
    applyPublicCategoryHandlesToProducts(SELLER_ID, products)
    expect(products[0].categories[0].handle).toBe("protein")
    expect(products[0].categories[0].parent_category.handle).toBe(
      "nutrition-supplements"
    )
  })
})
