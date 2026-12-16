import { describe, expect, test } from "bun:test";
import {
  ProductRailSort,
  ProductRailSource,
  StorefrontSectionDTO,
  StorefrontSectionType,
} from "@mercurjs/types";

import {
  linkFromUrl,
  moveAfter,
  newDraft,
  pageName,
  sameDraft,
  sectionProblem,
  sectionStatus,
  toBody,
  toDraft,
  type PickerRefs,
} from "../section-draft";

const refs: Pick<PickerRefs, "categories" | "brands"> = {
  categories: [
    { id: "cat_beauty", name: "Beauty", handle: "beauty", parent_handle: null },
    { id: "cat_skin", name: "Skin care", handle: "skin-care", parent_handle: "beauty" },
  ],
  brands: [{ id: "br_1", name: "Brand One", handle: "brand-one", is_featured: true }],
};

const NOW = new Date("2026-12-16T10:00:00.000Z");

function dto(partial: Partial<StorefrontSectionDTO>): StorefrontSectionDTO {
  return {
    id: "sec_1",
    seller_id: "sel_1",
    page_slug: "home",
    type: StorefrontSectionType.PRODUCT_RAIL,
    title: null,
    subtitle: null,
    see_all_url: null,
    config: { source: ProductRailSource.CATEGORY, category_id: "cat_beauty" },
    rank: 0,
    is_active: true,
    starts_at: null,
    ends_at: null,
    created_at: NOW,
    updated_at: NOW,
    deleted_at: null,
    ...partial,
  };
}

describe("banner links", () => {
  test("reads category, sub-category and brand addresses back into the picker", () => {
    expect(linkFromUrl("/c/beauty", refs)).toEqual({ type: "category", value: "cat_beauty" });
    expect(linkFromUrl("/c/beauty/skin-care", refs)).toEqual({ type: "category", value: "cat_skin" });
    expect(linkFromUrl("/brand/brand-one", refs)).toEqual({ type: "brand", value: "br_1" });
    expect(linkFromUrl("https://example.com/sale", refs)).toEqual({ type: "url", value: "https://example.com/sale" });
    expect(linkFromUrl("/c/unknown", refs)).toEqual({ type: "url", value: "/c/unknown" });
    expect(linkFromUrl("", refs)).toEqual({ type: "none", value: "" });
  });

  test("a banner saves the picked category as its storefront address", () => {
    const d = { ...newDraft(StorefrontSectionType.HERO_BANNER, "new:1"), image_url: "https://cdn.example.com/a.jpg" };
    d.link = { type: "category", value: "cat_skin" };
    expect(toBody(d, refs).config).toMatchObject({ cta_url: "/c/beauty/skin-care", image_url: "https://cdn.example.com/a.jpg" });
    expect(toBody({ ...d, link: { type: "none", value: "" } }, refs).config).toMatchObject({ cta_url: null });
  });
});

describe("round trip", () => {
  test("a saved shelf loads and saves back unchanged", () => {
    const section = dto({
      title: "Bestsellers",
      see_all_url: "/c/beauty",
      config: {
        source: ProductRailSource.CATEGORY,
        category_id: "cat_beauty",
        tag_id: "tag_best",
        sort: ProductRailSort.NEWEST,
        limit: 8,
        show_countdown: false,
      },
    });
    const d = toDraft(section, refs);
    expect(d.see_all).toBe(true);
    expect(d.see_all_custom).toBe("");
    expect(toBody(d, refs)).toEqual({
      type: StorefrontSectionType.PRODUCT_RAIL,
      title: "Bestsellers",
      subtitle: null,
      see_all_url: "/c/beauty",
      is_active: true,
      starts_at: null,
      ends_at: null,
      config: {
        source: ProductRailSource.CATEGORY,
        category_id: "cat_beauty",
        tag_id: "tag_best",
        sort: ProductRailSort.NEWEST,
        limit: 8,
        show_countdown: false,
      },
    });
  });

  test("a See all address that differs from the source is kept as typed", () => {
    const d = toDraft(dto({ see_all_url: "/offers" }), refs);
    expect(d.see_all_custom).toBe("/offers");
    expect(toBody(d, refs).see_all_url).toBe("/offers");
  });

  test("a manual shelf keeps the products in the order picked, and drops fields of other sources", () => {
    const d = { ...newDraft(StorefrontSectionType.PRODUCT_RAIL, "new:1"), source: ProductRailSource.MANUAL, category_id: "cat_beauty", product_ids: ["p2", "p1"] };
    const cfg = toBody(d, refs).config;
    expect(cfg.product_ids).toEqual(["p2", "p1"]);
    expect(cfg).not.toHaveProperty("category_id");
  });

  test("tile, brand and concern choices map to the stored flags", () => {
    const tiles = toDraft(dto({ type: StorefrontSectionType.CATEGORY_TILES, config: { only_home_tiles: false } }), refs);
    expect(tiles.tiles_mode).toBe("all");
    expect(toBody({ ...tiles, tiles_mode: "pick", category_ids: ["cat_beauty"] }, refs).config).toEqual({
      limit: 12,
      only_home_tiles: false,
      category_ids: ["cat_beauty"],
    });

    const brands = toDraft(dto({ type: StorefrontSectionType.BRAND_STRIP, config: { featured_only: true, limit: 6 } }), refs);
    expect(brands.brands_mode).toBe("featured");
    expect(toBody(brands, refs).config).toEqual({ featured_only: true, brand_ids: [], limit: 6 });

    const concern = toDraft(
      dto({ type: StorefrontSectionType.ATTRIBUTE_TILES, config: { attribute_handle: "concern", possible_value_ids: ["pv_1"] } }),
      refs
    );
    expect(concern.values_mode).toBe("pick");
    expect(toBody({ ...concern, values_mode: "all" }, refs).config).toEqual({ attribute_handle: "concern", possible_value_ids: [], limit: 12 });
  });

  test("dates are only sent while the section runs between dates", () => {
    const d = toDraft(dto({ starts_at: "2026-12-20T00:00:00.000Z", ends_at: "2026-12-26T18:30:00.000Z" }), refs);
    expect(d.schedule).toBe("between");
    expect(toBody(d, refs).starts_at).toBe("2026-12-20T00:00:00.000Z");
    expect(toBody({ ...d, schedule: "always" }, refs)).toMatchObject({ starts_at: null, ends_at: null });
  });

  test("an unchanged draft compares equal, an edited one does not", () => {
    const a = toDraft(dto({}), refs);
    expect(sameDraft(a, toDraft(dto({}), refs))).toBe(true);
    expect(sameDraft(a, { ...a, title: "New" })).toBe(false);
  });
});

describe("status", () => {
  const base = { is_active: true, schedule: "between" as const, starts_at: null, ends_at: null };
  test("hidden, scheduled, live and ended", () => {
    expect(sectionStatus({ ...base, is_active: false }, NOW).kind).toBe("hidden");
    expect(sectionStatus({ ...base, starts_at: "2026-12-22T00:00:00.000Z" }, NOW)).toEqual({ kind: "scheduled", at: "2026-12-22T00:00:00.000Z" });
    expect(sectionStatus({ ...base, starts_at: "2026-12-15T00:00:00.000Z", ends_at: "2026-12-21T00:00:00.000Z" }, NOW).kind).toBe("live");
    expect(sectionStatus({ ...base, ends_at: "2026-12-16T09:00:00.000Z" }, NOW).kind).toBe("ended");
    expect(sectionStatus({ ...base, schedule: "always", ends_at: "2026-12-01T00:00:00.000Z" }, NOW).kind).toBe("live");
  });
});

describe("problems", () => {
  test("names what is missing for each kind of section", () => {
    expect(sectionProblem(newDraft(StorefrontSectionType.HERO_BANNER, "n"), NOW)).toBe("noImage");
    expect(sectionProblem(newDraft(StorefrontSectionType.PRODUCT_RAIL, "n"), NOW)).toBe("noCategory");
    expect(sectionProblem({ ...newDraft(StorefrontSectionType.PRODUCT_RAIL, "n"), source: ProductRailSource.MANUAL }, NOW)).toBe("noProducts");
    expect(sectionProblem(newDraft(StorefrontSectionType.ATTRIBUTE_TILES, "n"), NOW)).toBe("noFilter");
    expect(sectionProblem({ ...newDraft(StorefrontSectionType.BRAND_STRIP, "n"), brands_mode: "pick" }, NOW)).toBe("noBrands");
    expect(sectionProblem(newDraft(StorefrontSectionType.CATEGORY_TILES, "n"), NOW)).toBeNull();
  });

  test("dates in the wrong order come first, then an ended schedule", () => {
    const d = { ...newDraft(StorefrontSectionType.CATEGORY_TILES, "n"), schedule: "between" as const };
    expect(sectionProblem({ ...d, starts_at: "2026-12-20T00:00:00.000Z", ends_at: "2026-12-19T00:00:00.000Z" }, NOW)).toBe("badDates");
    expect(sectionProblem({ ...d, ends_at: "2026-12-10T00:00:00.000Z" }, NOW)).toBe("ended");
  });
});

describe("helpers", () => {
  test("moveAfter places a copy right below its source", () => {
    expect(moveAfter(["a", "b", "c", "copy"], "copy", "a")).toEqual(["a", "copy", "b", "c"]);
    expect(moveAfter(["a", "b"], "b", null)).toEqual(["b", "a"]);
  });

  test("pageName reads page slugs", () => {
    expect(pageName("home")).toBe("Home");
    expect(pageName("diwali-offers")).toBe("Diwali offers");
    expect(pageName("category:beauty")).toBe("Category: beauty");
  });
});
