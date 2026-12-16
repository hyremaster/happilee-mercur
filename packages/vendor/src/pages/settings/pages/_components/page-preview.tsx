import { ProductRailSource, StorefrontSectionType } from "@mercurjs/types";
import { Button, Text, clx } from "@medusajs/ui";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";

import type { ProductRef } from "./product-picker";
import { isBanner, type PickerRefs, type SectionDraft } from "./section-draft";
import { useStatusText, type RowStatus } from "./section-list";

/** A category as the home tiles show it (from Navigation & Mega Menu). */
export type HomeTile = { id: string; label: string; imageUrl: string; accent: string; inTiles: boolean };

export type PreviewEntry = { draft: SectionDraft; status: RowStatus };

/** compact: the side panel; computer and phone: the full preview at real size. */
export type ViewSize = "compact" | "computer" | "phone";

type ViewProps = {
  entries: PreviewEntry[];
  selectedKey: string | null;
  refs: PickerRefs;
  homeTiles: HomeTile[];
  products: Map<string, ProductRef>;
  showAll: boolean;
  size: ViewSize;
};

const live = (s: RowStatus) => s.kind === "live" || s.kind === "new";

const SIZES = {
  compact: { gap: "gap-3", title: "text-[11px] leading-4", hero: "min-h-[96px]", promo: "min-h-[40px]", bannerPad: "p-2.5", bannerText: "text-[10px]", tileCols: "grid-cols-3", tileGap: "gap-1", tileText: "text-[9px] leading-3", tileRadius: "rounded-md", card: "w-16 p-1", cardImg: "h-10", cardText: "text-[9px] leading-3", pill: "px-2 text-[10px] leading-5", maxCards: 6, brand: "h-10 w-16 text-[9px]" },
  computer: { gap: "gap-8", title: "text-lg font-semibold", hero: "min-h-[280px]", promo: "min-h-[88px]", bannerPad: "p-6", bannerText: "text-sm", tileCols: "grid-cols-6", tileGap: "gap-3", tileText: "text-sm", tileRadius: "rounded-xl", card: "w-44 p-2.5", cardImg: "aspect-square", cardText: "text-sm", pill: "px-4 py-1.5 text-sm", maxCards: 6, brand: "h-16 w-32 text-sm" },
  phone: { gap: "gap-6", title: "text-base font-semibold", hero: "min-h-[180px]", promo: "min-h-[64px]", bannerPad: "p-4", bannerText: "text-xs", tileCols: "grid-cols-3", tileGap: "gap-2", tileText: "text-xs", tileRadius: "rounded-lg", card: "w-32 p-2", cardImg: "aspect-square", cardText: "text-xs", pill: "px-3 py-1 text-xs", maxCards: 6, brand: "h-12 w-24 text-xs" },
} as const;

/**
 * The page's sections as shoppers see them, drawn from the drafts so they
 * follow unsaved edits. At full size the selected section scrolls into view.
 */
export const PageSectionsView = ({ entries, selectedKey, refs, homeTiles, products, showAll, size }: ViewProps) => {
  const { t } = useTranslation();
  const statusText = useStatusText();
  const selectedRef = useRef<HTMLDivElement>(null);
  const sz = SIZES[size];
  const shown = entries.filter((e) => showAll || live(e.status));

  useEffect(() => {
    if (size !== "compact") selectedRef.current?.scrollIntoView({ block: "center" });
  }, [size]);

  if (shown.length === 0) {
    return (
      <Text size="small" className="text-ui-fg-subtle py-2">
        {t("storefrontPages.preview.empty")}
      </Text>
    );
  }

  return (
    <div className={clx("flex flex-col", sz.gap)}>
      {shown.map(({ draft, status }) => {
        const selected = draft.key === selectedKey;
        return (
          <div
            key={draft.key}
            ref={selected ? selectedRef : undefined}
            className={clx("rounded-md", selected && "outline outline-2 outline-offset-4 outline-[var(--fg-interactive)]", !live(status) && "opacity-50")}
          >
            {!live(status) && <div className="text-ui-fg-subtle mb-1 text-[10px] leading-3">{statusText(status)}</div>}
            {!isBanner(draft.type) && draft.title.trim() && (
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <span className={clx("truncate font-semibold", sz.title)}>{draft.title}</span>
                {draft.see_all && <span className={clx("text-ui-fg-interactive shrink-0", size === "compact" ? "text-[10px]" : "text-sm")}>{t("storefrontPreview.seeAll")}</span>}
              </div>
            )}
            <SectionBody draft={draft} refs={refs} homeTiles={homeTiles} products={products} size={size} />
          </div>
        );
      })}
    </div>
  );
};

type PagePreviewProps = Omit<ViewProps, "size"> & { onToggleAll: () => void };

/** The compact preview for the side panel: a phone-sized page with a hidden & scheduled toggle. */
export const PagePreview = ({ onToggleAll, ...props }: PagePreviewProps) => {
  const { t } = useTranslation();
  return (
    <div className="bg-ui-bg-subtle flex flex-col gap-2 p-3" data-testid="page-preview">
      <Button size="small" variant="secondary" className="self-end" aria-pressed={props.showAll} onClick={onToggleAll}>
        {props.showAll ? t("storefrontPages.preview.onlyLive") : t("storefrontPages.preview.includeAll")}
      </Button>
      <div className="border-ui-border-base bg-ui-bg-base mx-auto flex w-full max-w-[340px] flex-col gap-3 rounded-2xl border p-2.5">
        <div className="h-5 rounded-md bg-[#7F1D1D]" />
        <PageSectionsView {...props} size="compact" />
      </div>
    </div>
  );
};

const SectionBody = ({ draft, refs, homeTiles, products, size }: { draft: SectionDraft; refs: PickerRefs; homeTiles: HomeTile[]; products: Map<string, ProductRef>; size: ViewSize }) => {
  const { t } = useTranslation();
  const sz = SIZES[size];
  const limit = draft.limit;

  if (isBanner(draft.type)) {
    const hero = draft.type === StorefrontSectionType.HERO_BANNER;
    const image = size === "phone" && draft.mobile_image_url ? draft.mobile_image_url : draft.image_url;
    return (
      <div
        className={clx("relative flex flex-col justify-end gap-1.5 overflow-hidden rounded-lg", hero ? sz.hero : sz.promo, sz.bannerPad)}
        style={{ background: draft.accent_tint || "var(--bg-component)" }}
      >
        {image ? (
          <img src={image} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className={clx("text-ui-fg-muted", sz.bannerText)}>{t("storefrontPages.preview.noImage")}</span>
        )}
        {draft.badge_text && <span className={clx("relative w-fit rounded bg-white/90 px-1.5 font-medium", sz.bannerText)}>{draft.badge_text}</span>}
        {draft.cta_label && draft.link.type !== "none" && (
          <span className={clx("relative w-fit rounded-full bg-black px-3 py-0.5 font-medium text-white", sz.bannerText)}>{draft.cta_label}</span>
        )}
      </div>
    );
  }

  if (draft.type === StorefrontSectionType.CATEGORY_TILES) {
    const tiles =
      draft.tiles_mode === "pick"
        ? draft.category_ids.flatMap((id) => {
            const c = refs.categories.find((x) => x.id === id);
            const nav = homeTiles.find((h) => h.id === id);
            return c ? [{ id, label: nav?.label || c.name, imageUrl: nav?.imageUrl ?? "", accent: nav?.accent ?? "" }] : [];
          })
        : homeTiles.filter((h) => draft.tiles_mode === "all" || h.inTiles);
    return (
      <div className={clx("grid", sz.tileCols, sz.tileGap)}>
        {tiles.slice(0, limit).map((tile) => (
          <div key={tile.id} className={clx("flex aspect-square flex-col items-center justify-end overflow-hidden p-1", sz.tileRadius)} style={{ background: tile.accent || "var(--bg-component)" }}>
            {tile.imageUrl && <img src={tile.imageUrl} alt="" className="mb-0.5 h-3/5 w-full object-contain" />}
            <span className={clx("w-full truncate text-center font-medium", sz.tileText)}>{tile.label}</span>
          </div>
        ))}
      </div>
    );
  }

  if (draft.type === StorefrontSectionType.ATTRIBUTE_TILES) {
    const values = [...(refs.attributes.find((a) => a.handle === draft.attribute_handle)?.possible_values ?? [])].sort((a, b) => a.rank - b.rank);
    const picked = draft.values_mode === "pick" ? draft.possible_value_ids.flatMap((id) => values.filter((v) => v.id === id)) : values;
    return (
      <div className="flex flex-wrap gap-1.5">
        {picked.slice(0, limit).map((v) => (
          <span key={v.id} className={clx("border-ui-border-base rounded-full border", sz.pill)}>
            {v.value}
          </span>
        ))}
      </div>
    );
  }

  if (draft.type === StorefrontSectionType.BRAND_STRIP) {
    const brands =
      draft.brands_mode === "pick"
        ? draft.brand_ids.flatMap((id) => refs.brands.filter((b) => b.id === id))
        : refs.brands.filter((b) => draft.brands_mode === "all" || b.is_featured);
    return (
      <div className="flex gap-2 overflow-hidden">
        {brands.slice(0, limit).map((b) => (
          <span key={b.id} className={clx("border-ui-border-base flex shrink-0 items-center justify-center rounded-md border px-1 text-center", sz.brand)}>
            {b.name}
          </span>
        ))}
      </div>
    );
  }

  // Product shelf
  if (draft.source === ProductRailSource.BUY_AGAIN) {
    return (
      <Text size="xsmall" className="text-ui-fg-subtle">
        {t("storefrontPages.preview.buyAgain")}
      </Text>
    );
  }
  const cards =
    draft.source === ProductRailSource.MANUAL
      ? draft.product_ids.map((id) => ({ id, title: products.get(id)?.title ?? t("storefrontPages.preview.product"), thumbnail: products.get(id)?.thumbnail ?? null }))
      : Array.from({ length: Math.min(limit, sz.maxCards) }, (_, i) => ({ id: `p${i}`, title: t("storefrontPages.preview.product"), thumbnail: null }));
  return (
    <div className="flex gap-2 overflow-hidden">
      {cards.slice(0, limit).map((p) => (
        <div key={p.id} className={clx("border-ui-border-base shrink-0 rounded-md border", sz.card)}>
          <div className={clx("bg-ui-bg-component mb-1 overflow-hidden rounded", sz.cardImg)}>{p.thumbnail && <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />}</div>
          <div className={clx("line-clamp-2", sz.cardText)}>{p.title}</div>
        </div>
      ))}
    </div>
  );
};
