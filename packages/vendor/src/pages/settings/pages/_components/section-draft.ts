import {
  ProductRailSort,
  ProductRailSource,
  StorefrontSectionDTO,
  StorefrontSectionType,
} from "@mercurjs/types";

/** A category as the pickers need it; `parent_handle` is set for sub-categories. */
export type CategoryRef = { id: string; name: string; handle: string; parent_handle: string | null };
export type BrandRef = { id: string; name: string; handle: string; is_featured: boolean };
export type TagRef = { id: string; value: string };
export type AttributeRef = {
  id: string;
  name: string;
  handle: string;
  possible_values?: { id: string; value: string; rank: number }[];
};
export type PickerRefs = {
  categories: CategoryRef[];
  brands: BrandRef[];
  tags: TagRef[];
  attributes: AttributeRef[];
};

export type ScheduleMode = "always" | "between";
export type TilesMode = "home" | "all" | "pick";
export type BrandsMode = "featured" | "all" | "pick";
export type ValuesMode = "all" | "pick";
export type LinkType = "none" | "category" | "brand" | "url";
export type BannerLink = { type: LinkType; value: string };

export type SectionDraft = {
  /** The section id, or `new:<n>` for one not saved yet. */
  key: string;
  id: string | null;
  type: StorefrontSectionType;
  title: string;
  subtitle: string;
  is_active: boolean;
  schedule: ScheduleMode;
  /** ISO timestamps, or null. */
  starts_at: string | null;
  ends_at: string | null;
  see_all: boolean;
  /** A web address typed in; used when no address can be worked out from the source. */
  see_all_custom: string;
  limit: number;
  // Banners
  image_url: string;
  mobile_image_url: string;
  cta_label: string;
  link: BannerLink;
  accent_tint: string;
  badge_text: string;
  // Category tiles
  tiles_mode: TilesMode;
  category_ids: string[];
  // Concern tiles, and product shelves by a filter
  attribute_handle: string;
  values_mode: ValuesMode;
  possible_value_ids: string[];
  // Brand logos
  brands_mode: BrandsMode;
  brand_ids: string[];
  // Product shelf
  source: ProductRailSource;
  category_id: string;
  collection_id: string;
  tag_id: string;
  brand_id: string;
  attribute_value: string;
  product_ids: string[];
  sort: ProductRailSort;
  show_countdown: boolean;
};

export const MIN_LIMIT = 1;
export const MAX_LIMIT = 50;
export const DEFAULT_LIMIT = 12;

export const BANNER_TYPES = [StorefrontSectionType.HERO_BANNER, StorefrontSectionType.PROMO_BANNER];
export const isBanner = (type: StorefrontSectionType) => BANNER_TYPES.includes(type);

/** The order sections are offered in the Add section gallery. */
export const SECTION_TYPES: StorefrontSectionType[] = [
  StorefrontSectionType.HERO_BANNER,
  StorefrontSectionType.PROMO_BANNER,
  StorefrontSectionType.CATEGORY_TILES,
  StorefrontSectionType.ATTRIBUTE_TILES,
  StorefrontSectionType.BRAND_STRIP,
  StorefrontSectionType.PRODUCT_RAIL,
];

/** Sources offered for a new shelf. Collections are hidden in this panel, so only an existing shelf shows that source. */
export const SHELF_SOURCES: ProductRailSource[] = [
  ProductRailSource.CATEGORY,
  ProductRailSource.BRAND,
  ProductRailSource.TAG,
  ProductRailSource.ATTRIBUTE,
  ProductRailSource.MANUAL,
  ProductRailSource.BUY_AGAIN,
];

export const SHELF_SORTS: ProductRailSort[] = [
  ProductRailSort.DEFAULT,
  ProductRailSort.NEWEST,
  ProductRailSort.PRICE_ASC,
  ProductRailSort.PRICE_DESC,
  ProductRailSort.DISCOUNT,
];

const str = (v: unknown) => (typeof v === "string" ? v : "");
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const toIso = (v: Date | string | null | undefined): string | null => {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const clampLimit = (v: unknown) => Math.max(MIN_LIMIT, Math.min(MAX_LIMIT, Math.round(Number(v) || DEFAULT_LIMIT)));

/** Works out what a banner's button address points at, so the picker can show it. */
export function linkFromUrl(url: string, refs: Pick<PickerRefs, "categories" | "brands">): BannerLink {
  const u = url.trim();
  if (!u) return { type: "none", value: "" };
  const cat = u.match(/^\/c\/([^/?#]+)(?:\/([^/?#]+))?\/?$/);
  if (cat) {
    const [, parent, child] = cat;
    const hit = refs.categories.find((c) =>
      child ? c.handle === child && c.parent_handle === parent : c.handle === parent && !c.parent_handle
    );
    if (hit) return { type: "category", value: hit.id };
  }
  const brand = u.match(/^\/brand\/([^/?#]+)\/?$/);
  if (brand) {
    const hit = refs.brands.find((b) => b.handle === brand[1]);
    if (hit) return { type: "brand", value: hit.id };
  }
  return { type: "url", value: u };
}

export function categoryUrl(id: string, categories: CategoryRef[]): string {
  const c = categories.find((x) => x.id === id);
  if (!c) return "";
  return c.parent_handle ? `/c/${c.parent_handle}/${c.handle}` : `/c/${c.handle}`;
}

export function brandUrl(id: string, brands: BrandRef[]): string {
  const b = brands.find((x) => x.id === id);
  return b ? `/brand/${b.handle}` : "";
}

export function linkUrl(link: BannerLink, refs: Pick<PickerRefs, "categories" | "brands">): string {
  switch (link.type) {
    case "category":
      return categoryUrl(link.value, refs.categories);
    case "brand":
      return brandUrl(link.value, refs.brands);
    case "url":
      return link.value.trim();
    default:
      return "";
  }
}

/** The "See all" address that follows from the section's own choice, or "" when there is none. */
export function autoSeeAllUrl(d: SectionDraft, refs: Pick<PickerRefs, "categories" | "brands">): string {
  if (d.type !== StorefrontSectionType.PRODUCT_RAIL) return "";
  if (d.source === ProductRailSource.CATEGORY && d.category_id) return categoryUrl(d.category_id, refs.categories);
  if (d.source === ProductRailSource.BRAND && d.brand_id) return brandUrl(d.brand_id, refs.brands);
  return "";
}

export function seeAllUrl(d: SectionDraft, refs: Pick<PickerRefs, "categories" | "brands">): string {
  if (!d.see_all || isBanner(d.type)) return "";
  return d.see_all_custom.trim() || autoSeeAllUrl(d, refs);
}

export function newDraft(type: StorefrontSectionType, key: string): SectionDraft {
  return {
    key,
    id: null,
    type,
    title: "",
    subtitle: "",
    is_active: true,
    schedule: "always",
    starts_at: null,
    ends_at: null,
    see_all: type === StorefrontSectionType.PRODUCT_RAIL,
    see_all_custom: "",
    limit: DEFAULT_LIMIT,
    image_url: "",
    mobile_image_url: "",
    cta_label: "",
    link: { type: "none", value: "" },
    accent_tint: "",
    badge_text: "",
    tiles_mode: "home",
    category_ids: [],
    attribute_handle: "",
    values_mode: "all",
    possible_value_ids: [],
    brands_mode: "featured",
    brand_ids: [],
    source: ProductRailSource.CATEGORY,
    category_id: "",
    collection_id: "",
    tag_id: "",
    brand_id: "",
    attribute_value: "",
    product_ids: [],
    sort: ProductRailSort.DEFAULT,
    show_countdown: false,
  };
}

export function toDraft(sec: StorefrontSectionDTO, refs: Pick<PickerRefs, "categories" | "brands">): SectionDraft {
  const cfg = (sec.config ?? {}) as Record<string, unknown>;
  const d = newDraft(sec.type, sec.id);
  const starts = toIso(sec.starts_at);
  const ends = toIso(sec.ends_at);
  const categoryIds = strings(cfg.category_ids);
  const brandIds = strings(cfg.brand_ids);
  const valueIds = strings(cfg.possible_value_ids);
  const next: SectionDraft = {
    ...d,
    id: sec.id,
    title: sec.title ?? "",
    subtitle: sec.subtitle ?? "",
    is_active: sec.is_active,
    schedule: starts || ends ? "between" : "always",
    starts_at: starts,
    ends_at: ends,
    see_all: Boolean(sec.see_all_url),
    limit: clampLimit(cfg.limit),
    image_url: str(cfg.image_url),
    mobile_image_url: str(cfg.mobile_image_url),
    cta_label: str(cfg.cta_label),
    link: linkFromUrl(str(cfg.cta_url), refs),
    accent_tint: str(cfg.accent_tint),
    badge_text: str(cfg.badge_text),
    tiles_mode: categoryIds.length ? "pick" : cfg.only_home_tiles === false ? "all" : "home",
    category_ids: categoryIds,
    attribute_handle: str(cfg.attribute_handle),
    values_mode: valueIds.length ? "pick" : "all",
    possible_value_ids: valueIds,
    brands_mode: brandIds.length ? "pick" : cfg.featured_only === false ? "all" : "featured",
    brand_ids: brandIds,
    source: (cfg.source as ProductRailSource) || ProductRailSource.CATEGORY,
    category_id: str(cfg.category_id),
    collection_id: str(cfg.collection_id),
    tag_id: str(cfg.tag_id),
    brand_id: str(cfg.brand_id),
    attribute_value: str(cfg.attribute_value),
    product_ids: strings(cfg.product_ids),
    sort: (cfg.sort as ProductRailSort) || ProductRailSort.DEFAULT,
    show_countdown: Boolean(cfg.show_countdown),
  };
  // A stored "See all" address that the source would give anyway stays automatic.
  const stored = sec.see_all_url ?? "";
  next.see_all_custom = stored && stored !== autoSeeAllUrl(next, refs) ? stored : "";
  return next;
}

function toConfig(d: SectionDraft, refs: Pick<PickerRefs, "categories" | "brands">): Record<string, unknown> {
  switch (d.type) {
    case StorefrontSectionType.HERO_BANNER:
    case StorefrontSectionType.PROMO_BANNER:
      return {
        image_url: d.image_url.trim() || null,
        mobile_image_url: d.mobile_image_url.trim() || null,
        cta_label: d.cta_label.trim() || null,
        cta_url: linkUrl(d.link, refs) || null,
        accent_tint: d.accent_tint.trim() || null,
        badge_text: d.badge_text.trim() || null,
      };
    case StorefrontSectionType.CATEGORY_TILES:
      return {
        limit: d.limit,
        only_home_tiles: d.tiles_mode === "home",
        category_ids: d.tiles_mode === "pick" ? d.category_ids : [],
      };
    case StorefrontSectionType.ATTRIBUTE_TILES:
      return {
        attribute_handle: d.attribute_handle.trim().toLowerCase(),
        possible_value_ids: d.values_mode === "pick" ? d.possible_value_ids : [],
        limit: d.limit,
      };
    case StorefrontSectionType.BRAND_STRIP:
      return {
        featured_only: d.brands_mode === "featured",
        brand_ids: d.brands_mode === "pick" ? d.brand_ids : [],
        limit: d.limit,
      };
    case StorefrontSectionType.PRODUCT_RAIL: {
      const cfg: Record<string, unknown> = {
        source: d.source,
        sort: d.sort,
        limit: d.limit,
        show_countdown: d.show_countdown && d.schedule === "between" && Boolean(d.ends_at),
      };
      switch (d.source) {
        case ProductRailSource.CATEGORY:
          cfg.category_id = d.category_id || null;
          if (d.tag_id) cfg.tag_id = d.tag_id;
          break;
        case ProductRailSource.BRAND:
          cfg.brand_id = d.brand_id || null;
          if (d.tag_id) cfg.tag_id = d.tag_id;
          break;
        case ProductRailSource.TAG:
          cfg.tag_id = d.tag_id || null;
          break;
        case ProductRailSource.COLLECTION:
          cfg.collection_id = d.collection_id || null;
          break;
        case ProductRailSource.ATTRIBUTE:
          cfg.attribute_handle = d.attribute_handle.trim().toLowerCase() || null;
          cfg.attribute_value = d.attribute_value || null;
          break;
        case ProductRailSource.MANUAL:
          cfg.product_ids = d.product_ids;
          break;
        default:
          break;
      }
      return cfg;
    }
    default:
      return {};
  }
}

/** The request body to create or update the section. */
export function toBody(d: SectionDraft, refs: Pick<PickerRefs, "categories" | "brands">) {
  const between = d.schedule === "between";
  return {
    type: d.type,
    title: d.title.trim() || null,
    subtitle: d.subtitle.trim() || null,
    see_all_url: seeAllUrl(d, refs) || null,
    is_active: d.is_active,
    starts_at: between ? d.starts_at : null,
    ends_at: between ? d.ends_at : null,
    config: toConfig(d, refs),
  };
}

export function sameDraft(a: SectionDraft, b: SectionDraft): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export type SectionStatus =
  | { kind: "live" }
  | { kind: "hidden" }
  | { kind: "scheduled"; at: string }
  | { kind: "ended" };

/** Whether shoppers see the section at `now`, as the storefront decides it. */
export function sectionStatus(
  d: Pick<SectionDraft, "is_active" | "schedule" | "starts_at" | "ends_at">,
  now: Date
): SectionStatus {
  if (!d.is_active) return { kind: "hidden" };
  if (d.schedule === "between") {
    if (d.starts_at && new Date(d.starts_at).getTime() > now.getTime()) return { kind: "scheduled", at: d.starts_at };
    if (d.ends_at && new Date(d.ends_at).getTime() <= now.getTime()) return { kind: "ended" };
  }
  return { kind: "live" };
}

export type SectionProblem =
  | "noImage"
  | "noCategories"
  | "noFilter"
  | "noValues"
  | "noBrands"
  | "noCategory"
  | "noBrand"
  | "noTag"
  | "noCollection"
  | "noFilterValue"
  | "noProducts"
  | "badDates"
  | "ended";

/** Problems the server refuses to save. The others are warnings only. */
export const BLOCKING: SectionProblem[] = [
  "noFilter",
  "noCategory",
  "noBrand",
  "noTag",
  "noCollection",
  "noFilterValue",
  "noProducts",
  "badDates",
];

/** The most important thing wrong with the section, or null. */
export function sectionProblem(d: SectionDraft, now: Date): SectionProblem | null {
  if (d.schedule === "between" && d.starts_at && d.ends_at && new Date(d.ends_at) <= new Date(d.starts_at)) {
    return "badDates";
  }
  switch (d.type) {
    case StorefrontSectionType.HERO_BANNER:
    case StorefrontSectionType.PROMO_BANNER:
      if (!d.image_url.trim()) return "noImage";
      break;
    case StorefrontSectionType.CATEGORY_TILES:
      if (d.tiles_mode === "pick" && d.category_ids.length === 0) return "noCategories";
      break;
    case StorefrontSectionType.ATTRIBUTE_TILES:
      if (!d.attribute_handle) return "noFilter";
      if (d.values_mode === "pick" && d.possible_value_ids.length === 0) return "noValues";
      break;
    case StorefrontSectionType.BRAND_STRIP:
      if (d.brands_mode === "pick" && d.brand_ids.length === 0) return "noBrands";
      break;
    case StorefrontSectionType.PRODUCT_RAIL:
      if (d.source === ProductRailSource.CATEGORY && !d.category_id) return "noCategory";
      if (d.source === ProductRailSource.BRAND && !d.brand_id) return "noBrand";
      if (d.source === ProductRailSource.TAG && !d.tag_id) return "noTag";
      if (d.source === ProductRailSource.COLLECTION && !d.collection_id) return "noCollection";
      if (d.source === ProductRailSource.ATTRIBUTE && (!d.attribute_handle || !d.attribute_value)) return "noFilterValue";
      if (d.source === ProductRailSource.MANUAL && d.product_ids.length === 0) return "noProducts";
      break;
    default:
      break;
  }
  if (sectionStatus(d, now).kind === "ended") return "ended";
  return null;
}

export const isBlocking = (p: SectionProblem | null) => p !== null && BLOCKING.includes(p);

/** Moves `id` to sit right after `afterId` (or first when null). */
export function moveAfter(ids: string[], id: string, afterId: string | null): string[] {
  const rest = ids.filter((x) => x !== id);
  const at = afterId === null ? 0 : rest.indexOf(afterId) + 1;
  rest.splice(at, 0, id);
  return rest;
}

/** A readable name for a page slug: `home` → Home, `category:beauty` → Category: beauty. */
export function pageName(slug: string): string {
  const [head, ...tail] = slug.split(":");
  const nice = (s: string) => s.replace(/[-_]+/g, " ");
  const first = nice(head).charAt(0).toUpperCase() + nice(head).slice(1);
  return tail.length ? `${first}: ${nice(tail.join(":"))}` : first;
}
