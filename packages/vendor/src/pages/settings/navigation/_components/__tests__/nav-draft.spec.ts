import { describe, expect, test } from "bun:test";
import {
  MegaMenuMode,
  MegaMenuSourceType,
  MegaMenuTargetType,
} from "@mercurjs/types";

import {
  newSection,
  previewItems,
  promoLinkFromUrl,
  promoUrl,
  sameDraft,
  sectionProblem,
  sectionSummary,
  toDraft,
  toSaveBody,
  type CategoryDraft,
  type NavCategoryRef,
} from "../nav-draft";

const cat: NavCategoryRef = {
  id: "pcat_1",
  handle: "wellness",
  name: "Wellness & Ayurveda",
  nav_label: "Wellness",
  subcategories: [
    { id: "pcat_2", handle: "vitamins", name: "Vitamins", rank: 0 },
    { id: "pcat_3", handle: "ayurveda", name: "Ayurveda", rank: 1 },
  ],
};

describe("toDraft", () => {
  test("starts from the category when it has no settings yet", () => {
    const draft = toDraft(undefined, cat);
    expect(draft.nav_label).toBe("Wellness");
    expect(draft.sections).toEqual([]);
    expect(draft.accent_tint).toBe("");
  });

  test("keeps the saved settings and orders columns and items by rank", () => {
    const draft = toDraft(
      {
        nav_label: "Wellness+",
        tile_image_url: "https://cdn.example.com/t.png",
        mega_image_url: null,
        accent_tint: "#fce7f3",
        mega_cta_url: "/c/wellness",
        sections: [
          {
            id: "s2", title: "B", source_type: MegaMenuSourceType.BRANDS, attribute_handle: null,
            mode: MegaMenuMode.AUTO, max_items: 5, show_view_all: true, rank: 1, is_active: true, items: [],
          },
          {
            id: "s1", title: "A", source_type: MegaMenuSourceType.SUBCATEGORIES, attribute_handle: null,
            mode: MegaMenuMode.CURATED, max_items: 8, show_view_all: false, rank: 0, is_active: true,
            items: [
              { id: "i2", target_type: MegaMenuTargetType.CATEGORY, target_id: "pcat_3", label_override: null, href_override: null, rank: 1 },
              { id: "i1", target_type: MegaMenuTargetType.CATEGORY, target_id: "pcat_2", label_override: null, href_override: null, rank: 0 },
            ],
          },
        ],
      },
      cat
    );
    expect(draft.sections.map((s) => s.title)).toEqual(["A", "B"]);
    expect(draft.sections[0].items.map((i) => i.target_id)).toEqual(["pcat_2", "pcat_3"]);
    expect(draft.accent_tint).toBe("#fce7f3");
  });
});

describe("toSaveBody", () => {
  test("sends only what the editor owns, never the list's switches or order", () => {
    const draft: CategoryDraft = {
      nav_label: "  Wellness ",
      tile_image_url: "",
      mega_image_url: "https://cdn.example.com/m.png",
      accent_tint: "#FCE7F3",
      mega_cta_url: "/c/wellness",
      sections: [
        { ...newSection("subcategories"), title: " " },
        {
          ...newSection("links"),
          items: [
            { key: "a", target_type: MegaMenuTargetType.URL, target_id: "", label_override: "Offers", href_override: "/offers" },
            { key: "b", target_type: MegaMenuTargetType.URL, target_id: "", label_override: "", href_override: " " },
          ],
        },
      ],
    };
    const body = toSaveBody(draft);
    expect(body).not.toHaveProperty("show_in_nav");
    expect(body).not.toHaveProperty("show_in_home_tiles");
    expect(body).not.toHaveProperty("nav_rank");
    expect(body.nav_label).toBe("Wellness");
    expect(body.tile_image_url).toBeNull();
    expect(body.sections[0]).toMatchObject({ title: "Shop by type", rank: 0, mode: MegaMenuMode.AUTO });
    expect(body.sections[1]).toMatchObject({ mode: MegaMenuMode.CURATED, rank: 1 });
    expect(body.sections[1].items).toEqual([
      { target_type: MegaMenuTargetType.URL, target_id: null, label_override: "Offers", href_override: "/offers", rank: 0 },
    ]);
  });

  test("lower-cases the attribute of a filter column", () => {
    const body = toSaveBody({
      nav_label: "W", tile_image_url: "", mega_image_url: "", accent_tint: "", mega_cta_url: "",
      sections: [{ ...newSection("attribute"), attribute_handle: "Concern" }],
    });
    expect(body.sections[0].attribute_handle).toBe("concern");
  });
});

describe("sameDraft", () => {
  test("ignores item keys and spots real edits", () => {
    const a = toDraft(undefined, cat);
    const b = { ...a, sections: [] };
    expect(sameDraft(a, b)).toBe(true);
    expect(sameDraft(a, { ...a, nav_label: "Other" })).toBe(false);
  });
});

describe("sections", () => {
  test("summarises a column in plain words", () => {
    expect(sectionSummary(newSection("subcategories"))).toBe("Sub-categories · automatic, up to 6 · View all link");
    expect(sectionSummary({ ...newSection("brands"), mode: MegaMenuMode.CURATED, show_view_all: false })).toBe("Brands · 0 chosen");
  });

  test("flags columns that would show nothing", () => {
    expect(sectionProblem({ ...newSection("brands"), mode: MegaMenuMode.CURATED })).toBe("noItems");
    expect(sectionProblem({ ...newSection("attribute"), attribute_handle: "" })).toBe("noAttribute");
    expect(sectionProblem(newSection("subcategories"))).toBeNull();
  });
});

describe("promo link", () => {
  const brands = [{ id: "b1", handle: "acme", name: "Acme" }];

  test("reads a saved URL back as the choice it came from", () => {
    expect(promoLinkFromUrl("", cat, brands)).toEqual({ type: "category", value: "" });
    expect(promoLinkFromUrl("/c/wellness", cat, brands)).toEqual({ type: "category", value: "" });
    expect(promoLinkFromUrl("/c/wellness/ayurveda", cat, brands)).toEqual({ type: "subcategory", value: "pcat_3" });
    expect(promoLinkFromUrl("/brand/acme", cat, brands)).toEqual({ type: "brand", value: "b1" });
    expect(promoLinkFromUrl("https://example.com/offer", cat, brands)).toEqual({ type: "url", value: "https://example.com/offer" });
  });

  test("builds the storefront URL for each choice", () => {
    expect(promoUrl({ type: "category", value: "" }, cat, brands)).toBe("/c/wellness");
    expect(promoUrl({ type: "subcategory", value: "pcat_2" }, cat, brands)).toBe("/c/wellness/vitamins");
    expect(promoUrl({ type: "brand", value: "b1" }, cat, brands)).toBe("/brand/acme");
    expect(promoUrl({ type: "url", value: " /offers " }, cat, brands)).toBe("/offers");
    expect(promoUrl({ type: "brand", value: "" }, cat, brands)).toBe("");
  });
});

describe("previewItems", () => {
  test("shows what each column will list", () => {
    const refs = { subcategories: cat.subcategories, brands: [{ id: "b1", handle: "acme", name: "Acme" }], attributes: [] };
    expect(previewItems({ ...newSection("subcategories"), max_items: 1 }, refs)).toEqual(["Vitamins"]);
    expect(
      previewItems(
        {
          ...newSection("subcategories"),
          mode: MegaMenuMode.CURATED,
          items: [{ key: "k", target_type: MegaMenuTargetType.CATEGORY, target_id: "pcat_3", label_override: "", href_override: "" }],
        },
        refs
      )
    ).toEqual(["Ayurveda"]);
    expect(previewItems(newSection("brands"), refs)).toEqual(["Acme"]);
  });
});
