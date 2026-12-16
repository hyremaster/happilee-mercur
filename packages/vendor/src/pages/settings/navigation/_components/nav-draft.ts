import {
  MegaMenuMode,
  MegaMenuSourceType,
  MegaMenuTargetType,
} from "@mercurjs/types";

/**
 * The editable copy of one category's storefront settings, and the pure
 * helpers the Navigation page uses on it. The list's switches (top bar, home
 * tile) and its order save straight away and are not part of the draft.
 */

export type NavSubcategoryRef = { id: string; handle: string; name: string; rank: number };

export type NavCategoryRef = {
  id: string;
  handle: string;
  name: string;
  nav_label: string;
  subcategories: NavSubcategoryRef[];
};

export type BrandRef = { id: string; handle: string; name: string };

export type AttributeRef = {
  id: string;
  name: string;
  handle: string;
  possible_values?: { id: string; value: string; rank: number }[];
};

export type ItemDraft = {
  key: string;
  target_type: MegaMenuTargetType;
  target_id: string;
  label_override: string;
  href_override: string;
};

export type SectionDraft = {
  key: string;
  title: string;
  source_type: MegaMenuSourceType;
  attribute_handle: string;
  mode: MegaMenuMode;
  max_items: number;
  show_view_all: boolean;
  is_active: boolean;
  items: ItemDraft[];
};

export type CategoryDraft = {
  nav_label: string;
  tile_image_url: string;
  mega_image_url: string;
  accent_tint: string;
  mega_cta_url: string;
  sections: SectionDraft[];
};

type StoredItem = {
  id?: string;
  target_type: MegaMenuTargetType;
  target_id: string | null;
  label_override: string | null;
  href_override: string | null;
  rank: number;
};

type StoredSection = {
  id?: string;
  title: string;
  source_type: MegaMenuSourceType;
  attribute_handle: string | null;
  mode: MegaMenuMode;
  max_items: number;
  show_view_all: boolean;
  rank: number;
  is_active: boolean;
  items?: StoredItem[];
};

export type StoredConfig = {
  nav_label: string | null;
  tile_image_url: string | null;
  mega_image_url: string | null;
  accent_tint: string | null;
  mega_cta_url: string | null;
  sections?: StoredSection[];
};

let keySeq = 1;
const nextKey = (prefix: string) => `${prefix}-${keySeq++}`;

export const MIN_ITEMS = 1;
export const MAX_ITEMS = 20;

export function toDraft(existing: StoredConfig | undefined, cat: NavCategoryRef): CategoryDraft {
  const sections = [...(existing?.sections ?? [])].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0));
  return {
    nav_label: existing?.nav_label ?? cat.nav_label ?? cat.name,
    tile_image_url: existing?.tile_image_url ?? "",
    mega_image_url: existing?.mega_image_url ?? "",
    accent_tint: existing?.accent_tint ?? "",
    mega_cta_url: existing?.mega_cta_url ?? "",
    sections: sections.map((sec) => ({
      key: sec.id || nextKey("sec"),
      title: sec.title,
      source_type: sec.source_type,
      attribute_handle: sec.attribute_handle ?? "",
      mode: sec.mode,
      max_items: sec.max_items ?? 8,
      show_view_all: Boolean(sec.show_view_all),
      is_active: Boolean(sec.is_active),
      items: [...(sec.items ?? [])]
        .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
        .map((it) => ({
          key: it.id || nextKey("item"),
          target_type: it.target_type,
          target_id: it.target_id ?? "",
          label_override: it.label_override ?? "",
          href_override: it.href_override ?? "",
        })),
    })),
  };
}

const isUrlSource = (sec: SectionDraft) => sec.source_type === MegaMenuSourceType.CUSTOM_LINKS;

/** Custom links are always picked by hand. */
export const effectiveMode = (sec: SectionDraft): MegaMenuMode =>
  isUrlSource(sec) ? MegaMenuMode.CURATED : sec.mode;

const keptItems = (sec: SectionDraft) =>
  sec.items.filter((it) =>
    it.target_type === MegaMenuTargetType.URL ? Boolean(it.href_override.trim()) : Boolean(it.target_id.trim())
  );

export function toSaveBody(draft: CategoryDraft) {
  return {
    nav_label: draft.nav_label.trim() || null,
    tile_image_url: draft.tile_image_url.trim() || null,
    mega_image_url: draft.mega_image_url.trim() || null,
    accent_tint: draft.accent_tint.trim() || null,
    mega_cta_url: draft.mega_cta_url.trim() || null,
    sections: draft.sections.map((sec, rank) => ({
      title: sec.title.trim() || defaultTitle(sec.source_type),
      source_type: sec.source_type,
      attribute_handle:
        sec.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES && sec.attribute_handle.trim()
          ? sec.attribute_handle.trim().toLowerCase()
          : null,
      mode: effectiveMode(sec),
      max_items: Math.max(MIN_ITEMS, Math.min(MAX_ITEMS, Math.round(sec.max_items) || 8)),
      show_view_all: sec.show_view_all,
      rank,
      is_active: sec.is_active,
      items: keptItems(sec).map((it, itemRank) => ({
        target_type: it.target_type,
        target_id: it.target_type === MegaMenuTargetType.URL ? null : it.target_id.trim(),
        label_override: it.label_override.trim() || null,
        href_override: it.href_override.trim() || null,
        rank: itemRank,
      })),
    })),
  };
}

/** Same settings, ignoring the client-side keys. */
export function sameDraft(a: CategoryDraft, b: CategoryDraft): boolean {
  const strip = (d: CategoryDraft) => ({
    ...d,
    sections: d.sections.map(({ key: _k, items, ...rest }) => ({
      ...rest,
      items: items.map(({ key: _i, ...item }) => item),
    })),
  });
  return JSON.stringify(strip(a)) === JSON.stringify(strip(b));
}

export type ColumnPreset = "subcategories" | "brands" | "attribute" | "links";

const PRESET_SOURCE: Record<ColumnPreset, MegaMenuSourceType> = {
  subcategories: MegaMenuSourceType.SUBCATEGORIES,
  brands: MegaMenuSourceType.BRANDS,
  attribute: MegaMenuSourceType.ATTRIBUTE_VALUES,
  links: MegaMenuSourceType.CUSTOM_LINKS,
};

export function defaultTitle(source: MegaMenuSourceType): string {
  switch (source) {
    case MegaMenuSourceType.BRANDS:
      return "Top brands";
    case MegaMenuSourceType.ATTRIBUTE_VALUES:
      return "Shop by concern";
    case MegaMenuSourceType.CUSTOM_LINKS:
      return "Featured";
    default:
      return "Shop by type";
  }
}

export function newSection(preset: ColumnPreset): SectionDraft {
  const source = PRESET_SOURCE[preset];
  const handPicked = preset === "links";
  return {
    key: nextKey("sec"),
    title: defaultTitle(source),
    source_type: source,
    attribute_handle: preset === "attribute" ? "concern" : "",
    mode: handPicked ? MegaMenuMode.CURATED : MegaMenuMode.AUTO,
    max_items: preset === "brands" ? 5 : 6,
    show_view_all: !handPicked,
    is_active: true,
    items: [],
  };
}

export function targetTypeFor(source: MegaMenuSourceType): MegaMenuTargetType {
  switch (source) {
    case MegaMenuSourceType.BRANDS:
      return MegaMenuTargetType.BRAND;
    case MegaMenuSourceType.ATTRIBUTE_VALUES:
      return MegaMenuTargetType.ATTRIBUTE_VALUE;
    case MegaMenuSourceType.CUSTOM_LINKS:
      return MegaMenuTargetType.URL;
    default:
      return MegaMenuTargetType.CATEGORY;
  }
}

export const SOURCE_LABEL: Record<MegaMenuSourceType, string> = {
  [MegaMenuSourceType.SUBCATEGORIES]: "Sub-categories",
  [MegaMenuSourceType.BRANDS]: "Brands",
  [MegaMenuSourceType.ATTRIBUTE_VALUES]: "A product filter",
  [MegaMenuSourceType.CUSTOM_LINKS]: "My own links",
};

export function sectionSummary(sec: SectionDraft): string {
  const parts = [SOURCE_LABEL[sec.source_type]];
  parts.push(
    effectiveMode(sec) === MegaMenuMode.AUTO
      ? `automatic, up to ${sec.max_items}`
      : `${keptItems(sec).length} chosen`
  );
  if (sec.show_view_all) parts.push("View all link");
  if (!sec.is_active) parts.push("hidden");
  return parts.join(" · ");
}

export type SectionProblem = "noItems" | "noAttribute";

/** Why a column would show nothing on the storefront, if it would. */
export function sectionProblem(sec: SectionDraft): SectionProblem | null {
  if (sec.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES && !sec.attribute_handle.trim()) {
    return "noAttribute";
  }
  if (effectiveMode(sec) === MegaMenuMode.CURATED && keptItems(sec).length === 0) {
    return "noItems";
  }
  return null;
}

export type PromoLinkType = "category" | "subcategory" | "brand" | "url";
export type PromoLink = { type: PromoLinkType; value: string };

export function promoLinkFromUrl(url: string, cat: NavCategoryRef, brands: BrandRef[]): PromoLink {
  const u = url.trim();
  if (!u || u === `/c/${cat.handle}`) return { type: "category", value: "" };
  const sub = cat.subcategories.find((s) => u === `/c/${cat.handle}/${s.handle}`);
  if (sub) return { type: "subcategory", value: sub.id };
  const brand = brands.find((b) => u === `/brand/${b.handle}`);
  if (brand) return { type: "brand", value: brand.id };
  return { type: "url", value: u };
}

/** The storefront URL for a choice, or "" while the choice is incomplete. */
export function promoUrl(link: PromoLink, cat: NavCategoryRef, brands: BrandRef[]): string {
  switch (link.type) {
    case "category":
      return `/c/${cat.handle}`;
    case "subcategory": {
      const sub = cat.subcategories.find((s) => s.id === link.value);
      return sub ? `/c/${cat.handle}/${sub.handle}` : "";
    }
    case "brand": {
      const brand = brands.find((b) => b.id === link.value);
      return brand ? `/brand/${brand.handle}` : "";
    }
    default:
      return link.value.trim();
  }
}

export type PreviewRefs = {
  subcategories: NavSubcategoryRef[];
  brands: BrandRef[];
  attributes: AttributeRef[];
};

/**
 * What a column lists in the preview. Automatic columns show a sample in
 * catalogue order: the storefront orders them by popularity.
 */
export function previewItems(sec: SectionDraft, refs: PreviewRefs): string[] {
  const attr = refs.attributes.find(
    (a) => a.handle.toLowerCase() === sec.attribute_handle.trim().toLowerCase()
  );
  const values = [...(attr?.possible_values ?? [])].sort((a, b) => a.rank - b.rank);

  if (effectiveMode(sec) === MegaMenuMode.AUTO) {
    const pool =
      sec.source_type === MegaMenuSourceType.BRANDS
        ? refs.brands.map((b) => b.name)
        : sec.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES
          ? values.map((v) => v.value)
          : refs.subcategories.map((s) => s.name);
    return pool.slice(0, sec.max_items);
  }

  return keptItems(sec).map((it) => {
    if (it.label_override.trim()) return it.label_override.trim();
    switch (it.target_type) {
      case MegaMenuTargetType.BRAND:
        return refs.brands.find((b) => b.id === it.target_id)?.name ?? "Brand";
      case MegaMenuTargetType.ATTRIBUTE_VALUE:
        return values.find((v) => v.id === it.target_id)?.value ?? "Value";
      case MegaMenuTargetType.URL:
        return it.href_override.trim();
      default:
        return refs.subcategories.find((s) => s.id === it.target_id)?.name ?? "Sub-category";
    }
  });
}
