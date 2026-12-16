import {
  applyPublicCategoryHandlesToProducts,
  sellerCategoryPrefix,
  toInternalCategoryHandle,
  toPublicCategoryHandle,
  toPublicCategoryUrl,
} from "../store-category-handles"

const SELLER_ID = "sel_01EXAMPLE00000000000AB12CD34"

describe("store-category-handles", () => {
  test("derives deterministic 8-char lowercase prefix from seller id", () => {
    expect(sellerCategoryPrefix(SELLER_ID)).toBe("ab12cd34")
  })

  test("strips seller prefix from public category handles", () => {
    expect(toPublicCategoryHandle(SELLER_ID, "ab12cd34-beauty-cosmetics")).toBe(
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
      "ab12cd34-beauty-cosmetics"
    )
    expect(
      toInternalCategoryHandle(SELLER_ID, "ab12cd34-beauty-cosmetics")
    ).toBe("ab12cd34-beauty-cosmetics")
    expect(toInternalCategoryHandle(SELLER_ID, undefined, "Skin & Hair")).toBe(
      "ab12cd34-skin-hair"
    )
  })

  test("rewrites legacy /c/<prefix>-... URLs while preserving query strings", () => {
    expect(toPublicCategoryUrl(SELLER_ID, "/c/ab12cd34-beauty-cosmetics")).toBe(
      "/c/beauty-cosmetics"
    )
    expect(
      toPublicCategoryUrl(
        SELLER_ID,
        "/c/ab12cd34-nutrition-supplements/ab12cd34-protein?sort=price"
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
            handle: "ab12cd34-protein",
            parent_category: { handle: "ab12cd34-nutrition-supplements" },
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
