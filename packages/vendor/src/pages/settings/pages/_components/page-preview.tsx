import { ProductRailSource, StorefrontSectionType } from "@mercurjs/types";
import { Button, Container, Heading, Text, clx } from "@medusajs/ui";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import type { ProductRef } from "./product-picker";
import { isBanner, type PickerRefs, type SectionDraft } from "./section-draft";
import { useStatusText, type RowStatus } from "./section-list";

/** A category as the home tiles show it (from Navigation & Mega Menu). */
export type HomeTile = { id: string; label: string; imageUrl: string; accent: string; inTiles: boolean };

export type PreviewEntry = { draft: SectionDraft; status: RowStatus };

type PagePreviewProps = {
  pageLabel: string;
  entries: PreviewEntry[];
  selectedKey: string | null;
  refs: PickerRefs;
  homeTiles: HomeTile[];
  products: Map<string, ProductRef>;
};

const live = (s: RowStatus) => s.kind === "live" || s.kind === "new";

/** The page as shoppers see it now, drawn from the drafts so it follows unsaved edits. */
export const PagePreview = ({ pageLabel, entries, selectedKey, refs, homeTiles, products }: PagePreviewProps) => {
  const { t } = useTranslation();
  const statusText = useStatusText();
  const [showAll, setShowAll] = useState(false);
  const shown = entries.filter((e) => showAll || live(e.status));

  return (
    <div className="flex flex-col gap-2">
      <Container className="overflow-hidden p-0" data-testid="page-preview">
        <div className="border-ui-border-base flex items-center justify-between gap-2 border-b px-3 py-2">
          <Heading level="h3">{t("storefrontPages.preview.title", { page: pageLabel })}</Heading>
          <Button size="small" variant="secondary" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)}>
            {showAll ? t("storefrontPages.preview.onlyLive") : t("storefrontPages.preview.includeAll")}
          </Button>
        </div>
        <div className="bg-ui-bg-subtle p-3">
          <div className="border-ui-border-base bg-ui-bg-base mx-auto flex max-w-[340px] flex-col gap-3 rounded-2xl border p-2.5">
            <div className="h-5 rounded-md bg-[#7F1D1D]" />
            {shown.length === 0 && (
              <Text size="xsmall" className="text-ui-fg-subtle py-2">
                {t("storefrontPages.preview.empty")}
              </Text>
            )}
            {shown.map(({ draft, status }) => (
              <div
                key={draft.key}
                className={clx("rounded-md", draft.key === selectedKey && "outline outline-2 outline-offset-2 outline-[var(--fg-interactive)]", !live(status) && "opacity-50")}
              >
                {!live(status) && <div className="text-ui-fg-subtle mb-0.5 text-[10px] leading-3">{statusText(status)}</div>}
                {!isBanner(draft.type) && draft.title.trim() && (
                  <div className="mb-1 flex items-baseline justify-between gap-2">
                    <span className="truncate text-[11px] font-semibold leading-4">{draft.title}</span>
                    {draft.see_all && <span className="text-ui-fg-interactive shrink-0 text-[10px]">›</span>}
                  </div>
                )}
                <SectionBody draft={draft} refs={refs} homeTiles={homeTiles} products={products} />
              </div>
            ))}
          </div>
        </div>
      </Container>
      <Text size="xsmall" className="text-ui-fg-subtle px-1">
        {t("storefrontPages.preview.hint")}
      </Text>
    </div>
  );
};

const SectionBody = ({ draft, refs, homeTiles, products }: { draft: SectionDraft; refs: PickerRefs; homeTiles: HomeTile[]; products: Map<string, ProductRef> }) => {
  const { t } = useTranslation();
  const limit = draft.limit;

  if (isBanner(draft.type)) {
    const hero = draft.type === StorefrontSectionType.HERO_BANNER;
    return (
      <div
        className={clx("relative flex flex-col justify-end gap-1 overflow-hidden rounded-lg p-2.5", hero ? "min-h-[96px]" : "min-h-[40px]")}
        style={{ background: draft.accent_tint || "var(--bg-component)" }}
      >
        {draft.image_url ? (
          <img src={draft.image_url} alt="" className="absolute inset-0 h-full w-full object-cover" />
        ) : (
          <span className="text-ui-fg-muted text-[10px]">{t("storefrontPages.preview.noImage")}</span>
        )}
        {draft.badge_text && <span className="relative w-fit rounded bg-white/90 px-1.5 text-[10px] font-medium">{draft.badge_text}</span>}
        {draft.cta_label && draft.link.type !== "none" && (
          <span className="relative w-fit rounded-full bg-black px-2 py-0.5 text-[10px] font-medium text-white">{draft.cta_label}</span>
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
      <div className="grid grid-cols-3 gap-1">
        {tiles.slice(0, limit).map((tile) => (
          <div key={tile.id} className="flex aspect-square flex-col items-center justify-end overflow-hidden rounded-md p-1" style={{ background: tile.accent || "var(--bg-component)" }}>
            {tile.imageUrl && <img src={tile.imageUrl} alt="" className="mb-0.5 h-3/5 w-full object-contain" />}
            <span className="w-full truncate text-center text-[9px] leading-3">{tile.label}</span>
          </div>
        ))}
      </div>
    );
  }

  if (draft.type === StorefrontSectionType.ATTRIBUTE_TILES) {
    const values = [...(refs.attributes.find((a) => a.handle === draft.attribute_handle)?.possible_values ?? [])].sort((a, b) => a.rank - b.rank);
    const picked = draft.values_mode === "pick" ? draft.possible_value_ids.flatMap((id) => values.filter((v) => v.id === id)) : values;
    return (
      <div className="flex flex-wrap gap-1">
        {picked.slice(0, limit).map((v) => (
          <span key={v.id} className="border-ui-border-base rounded-full border px-2 text-[10px] leading-5">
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
      <div className="flex gap-1 overflow-hidden">
        {brands.slice(0, limit).map((b) => (
          <span key={b.id} className="border-ui-border-base flex h-10 w-16 shrink-0 items-center justify-center rounded-md border px-1 text-center text-[9px] leading-3">
            {b.name}
          </span>
        ))}
      </div>
    );
  }

  // Product shelf
  if (draft.source === ProductRailSource.BUY_AGAIN) {
    return <Text size="xsmall" className="text-ui-fg-subtle">{t("storefrontPages.preview.buyAgain")}</Text>;
  }
  const cards =
    draft.source === ProductRailSource.MANUAL
      ? draft.product_ids.map((id) => ({ id, title: products.get(id)?.title ?? t("storefrontPages.preview.product"), thumbnail: products.get(id)?.thumbnail ?? null }))
      : Array.from({ length: Math.min(limit, 6) }, (_, i) => ({ id: `p${i}`, title: t("storefrontPages.preview.product"), thumbnail: null }));
  return (
    <div className="flex gap-1 overflow-hidden">
      {cards.slice(0, limit).map((p) => (
        <div key={p.id} className="border-ui-border-base w-16 shrink-0 rounded-md border p-1">
          <div className="bg-ui-bg-component mb-0.5 h-10 overflow-hidden rounded">{p.thumbnail && <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />}</div>
          <div className="line-clamp-2 text-[9px] leading-3">{p.title}</div>
        </div>
      ))}
    </div>
  );
};
