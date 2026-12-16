import { ArrowUpRightOnBox, EllipsisHorizontal, ExclamationCircle, Plus } from "@medusajs/icons";
import { Container, DropdownMenu, Heading, IconButton, Input, Label, Select, Switch, Text, clx } from "@medusajs/ui";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";

import { ColumnCard } from "./column-card";
import { ImageUploadField } from "./image-upload-field";
import {
  newSection,
  promoLinkFromUrl,
  promoUrl,
  type AttributeRef,
  type BrandRef,
  type CategoryDraft,
  type ColumnPreset,
  type NavCategoryRef,
  type PromoLinkType,
} from "./nav-draft";

export const LABEL_MAX = 40;

const SWATCHES = [
  { hex: "#FCE7F3", name: "Rose" },
  { hex: "#E0F2FE", name: "Sky" },
  { hex: "#DCFCE7", name: "Mint" },
  { hex: "#FEF3C7", name: "Sand" },
  { hex: "#EDE9FE", name: "Lilac" },
  { hex: "#F4F4F5", name: "Grey" },
];

const PRESETS: ColumnPreset[] = ["subcategories", "brands", "attribute", "links"];

type CategoryEditorProps = {
  category: NavCategoryRef;
  draft: CategoryDraft;
  onChange: (next: CategoryDraft) => void;
  inNav: boolean;
  inTiles: boolean;
  onToggleNav: (value: boolean) => void;
  onToggleTiles: (value: boolean) => void;
  position: string;
  empty: boolean;
  canReset: boolean;
  onReset: () => void;
  brands: BrandRef[];
  attributes: AttributeRef[];
};

const Card = ({ title, hint, action, children }: { title: string; hint: string; action?: React.ReactNode; children: React.ReactNode }) => (
  <Container className="divide-y p-0">
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="min-w-0">
        <Heading level="h3">{title}</Heading>
        <Text size="xsmall" className="text-ui-fg-subtle">
          {hint}
        </Text>
      </div>
      {action}
    </div>
    {children}
  </Container>
);

/** Everything about one category, grouped by where shoppers see it. */
export const CategoryEditor = ({
  category,
  draft,
  onChange,
  inNav,
  inTiles,
  onToggleNav,
  onToggleTiles,
  position,
  empty,
  canReset,
  onReset,
  brands,
  attributes,
}: CategoryEditorProps) => {
  const { t } = useTranslation();
  const labelId = useId();
  const linkId = useId();
  const [openKey, setOpenKey] = useState<string | null>(null);

  const set = (patch: Partial<CategoryDraft>) => onChange({ ...draft, ...patch });
  const link = promoLinkFromUrl(draft.mega_cta_url, category, brands);
  const label = draft.nav_label.trim() || category.name;
  const customAccent = draft.accent_tint && !SWATCHES.some((s) => s.hex.toLowerCase() === draft.accent_tint.toLowerCase());

  const setLink = (type: PromoLinkType, value = "") =>
    set({ mega_cta_url: type === "url" ? value : promoUrl({ type, value }, category, brands) || (type === "category" ? "" : draft.mega_cta_url) });

  const moveSection = (index: number, delta: -1 | 1) => {
    const next = [...draft.sections];
    const [moved] = next.splice(index, 1);
    next.splice(index + delta, 0, moved);
    set({ sections: next });
  };

  return (
    <div className="flex flex-col gap-3" data-testid="nav-editor">
      <Container className="flex items-start justify-between gap-3 px-4 py-3">
        <div className="min-w-0">
          <Heading level="h2">{category.name}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontNav.editor.shownAs")} <span className="text-ui-fg-base font-medium">{label}</span> {t("storefrontNav.editor.inTopBar")}
            {" · "}/{category.handle}
            {" · "}
            <Link to={`/categories/${category.id}`} className="text-ui-fg-interactive hover:text-ui-fg-interactive-hover inline-flex items-center gap-0.5">
              {t("storefrontNav.editor.manageCategory")}
              <ArrowUpRightOnBox className="size-3.5" />
            </Link>
          </Text>
        </div>
        {canReset && (
          <DropdownMenu>
            <DropdownMenu.Trigger asChild>
              <IconButton size="small" variant="transparent" aria-label={t("storefrontNav.editor.moreActions")}>
                <EllipsisHorizontal />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item onClick={onReset} className="text-ui-fg-error">
                {t("storefrontNav.reset")}…
              </DropdownMenu.Item>
            </DropdownMenu.Content>
          </DropdownMenu>
        )}
      </Container>

      {empty && (
        <div className="bg-ui-tag-orange-bg border-ui-tag-orange-border text-ui-tag-orange-text flex items-start gap-2 rounded-lg border px-4 py-2.5">
          <ExclamationCircle className="mt-0.5 shrink-0" />
          <Text size="small">
            {t("storefrontNav.editor.emptyWarning", { label })}{" "}
            <Link to={`/categories/${category.id}`} className="font-medium underline">
              {t("storefrontNav.editor.addProducts")}
            </Link>
          </Text>
        </div>
      )}

      <Card
        title={t("storefrontNav.topBar.title")}
        hint={t("storefrontNav.topBar.hint")}
        action={
          <label className="txt-compact-small flex items-center gap-2">
            <Switch checked={inNav} onCheckedChange={onToggleNav} />
            {t("storefrontNav.topBar.show")}
          </label>
        }
      >
        <div className="grid grid-cols-1 gap-4 px-4 py-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Label size="small" weight="plus" htmlFor={labelId}>
              {t("storefrontNav.topBar.label")}
            </Label>
            <Input id={labelId} size="small" maxLength={LABEL_MAX} value={draft.nav_label} placeholder={category.name} onChange={(e) => set({ nav_label: e.target.value })} />
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("storefrontNav.topBar.labelHint", { length: draft.nav_label.length, max: LABEL_MAX })}
            </Text>
          </div>
          <div className="flex flex-col gap-1">
            <Text size="small" weight="plus">
              {t("storefrontNav.topBar.position")}
            </Text>
            <Text size="small" className="text-ui-fg-subtle flex min-h-[32px] items-center">
              {position}
            </Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("storefrontNav.topBar.positionHint")}
            </Text>
          </div>
        </div>
      </Card>

      <Card
        title={t("storefrontNav.tile.title")}
        hint={t("storefrontNav.tile.hint")}
        action={
          <label className="txt-compact-small flex items-center gap-2">
            <Switch checked={inTiles} onCheckedChange={onToggleTiles} />
            {t("storefrontNav.tile.show")}
          </label>
        }
      >
        <div className="flex flex-wrap gap-6 px-4 py-3">
          <ImageUploadField
            label={t("storefrontNav.fields.tileImageUrl")}
            value={draft.tile_image_url}
            onChange={(url) => set({ tile_image_url: url })}
            sizeHint={t("storefrontNav.tile.size")}
            shape="square"
            background={draft.accent_tint}
            testId="nav-tile-image"
          />
          <div className="flex flex-col gap-1.5">
            <Text size="small" weight="plus">
              {t("storefrontNav.tile.colour")}
            </Text>
            <fieldset className="flex flex-wrap items-center gap-2 m-0 min-w-0 border-0 p-0"><legend className="sr-only">{t("storefrontNav.tile.colour")}</legend>
              {SWATCHES.map((s) => {
                const on = draft.accent_tint.toLowerCase() === s.hex.toLowerCase();
                return (
                  <button
                    key={s.hex}
                    type="button"
                                        aria-pressed={on}
                    aria-label={s.name}
                    onClick={() => set({ accent_tint: s.hex })}
                    className={clx("border-ui-border-base size-8 rounded-full border outline-none focus-visible:shadow-borders-focus", on && "shadow-borders-interactive-with-active")}
                    style={{ background: s.hex }}
                  />
                );
              })}
              <label
                className={clx(
                  "border-ui-border-base txt-compact-xsmall flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2",
                  customAccent && "shadow-borders-interactive-with-active"
                )}
              >
                <input
                  type="color"
                  value={customAccent ? draft.accent_tint : "#ffffff"}
                  onChange={(e) => set({ accent_tint: e.target.value.toUpperCase() })}
                  className="size-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
                  aria-label={t("storefrontNav.tile.custom")}
                />
                {t("storefrontNav.tile.custom")}
              </label>
            </fieldset>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {t("storefrontNav.tile.colourHint")}
            </Text>
          </div>
        </div>
      </Card>

      <Card title={t("storefrontNav.mega.title")} hint={t("storefrontNav.mega.hint", { label })}>
        <div className="flex flex-wrap gap-6 px-4 py-3">
          <ImageUploadField
            label={t("storefrontNav.fields.megaImageUrl")}
            value={draft.mega_image_url}
            onChange={(url) => set({ mega_image_url: url })}
            sizeHint={t("storefrontNav.mega.size")}
            shape="portrait"
            optional
            testId="nav-mega-image"
          />
          <div className="flex min-w-[220px] flex-1 flex-col gap-1.5">
            <Label size="small" weight="plus" htmlFor={linkId}>
              {t("storefrontNav.mega.linkLabel")}
            </Label>
            <Select size="small" value={link.type} disabled={!draft.mega_image_url} onValueChange={(v) => setLink(v as PromoLinkType)}>
              <Select.Trigger id={linkId}>
                <Select.Value />
              </Select.Trigger>
              <Select.Content>
                <Select.Item value="category">{t("storefrontNav.mega.linkCategory", { label })}</Select.Item>
                <Select.Item value="subcategory" disabled={category.subcategories.length === 0}>
                  {t("storefrontNav.mega.linkSub")}
                </Select.Item>
                <Select.Item value="brand" disabled={brands.length === 0}>
                  {t("storefrontNav.mega.linkBrand")}
                </Select.Item>
                <Select.Item value="url">{t("storefrontNav.mega.linkUrl")}</Select.Item>
              </Select.Content>
            </Select>
            {draft.mega_image_url && link.type === "subcategory" && (
              <Select size="small" value={link.value} onValueChange={(v) => setLink("subcategory", v)}>
                <Select.Trigger>
                  <Select.Value placeholder={t("storefrontNav.selectCategory")} />
                </Select.Trigger>
                <Select.Content>
                  {category.subcategories.map((s) => (
                    <Select.Item key={s.id} value={s.id}>
                      {s.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            )}
            {draft.mega_image_url && link.type === "brand" && (
              <Select size="small" value={link.value} onValueChange={(v) => setLink("brand", v)}>
                <Select.Trigger>
                  <Select.Value placeholder={t("storefrontNav.selectBrand")} />
                </Select.Trigger>
                <Select.Content>
                  {brands.map((b) => (
                    <Select.Item key={b.id} value={b.id}>
                      {b.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            )}
            {draft.mega_image_url && link.type === "url" && (
              <Input size="small" placeholder="/offers or https://…" aria-label={t("storefrontNav.mega.linkUrl")} value={link.value} onChange={(e) => setLink("url", e.target.value)} />
            )}
            <Text size="xsmall" className="text-ui-fg-subtle">
              {draft.mega_image_url ? t("storefrontNav.mega.linkHint", { url: draft.mega_cta_url || `/c/${category.handle}` }) : t("storefrontNav.mega.linkNeedsImage")}
            </Text>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <div>
            <Text size="small" weight="plus">
              {t("storefrontNav.columns.title")}
            </Text>
            <Text size="xsmall" className="text-ui-fg-subtle">
              {draft.sections.length === 0 ? t("storefrontNav.columns.noneYet") : t("storefrontNav.columns.count", { count: draft.sections.length })}
            </Text>
          </div>
          <DropdownMenu>
            <DropdownMenu.Trigger asChild>
              <button type="button" className="txt-compact-small-plus border-ui-border-base bg-ui-bg-base hover:bg-ui-bg-base-hover inline-flex min-h-[32px] items-center gap-1.5 rounded-md border px-3 outline-none focus-visible:shadow-borders-focus">
                <Plus />
                {t("storefrontNav.addColumn")}
              </button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end" className="w-[260px]">
              {PRESETS.map((p) => (
                <DropdownMenu.Item
                  key={p}
                  onClick={() => {
                    const sec = newSection(p);
                    if (p === "attribute") sec.attribute_handle = attributes.find((a) => a.handle.toLowerCase() === "concern")?.handle ?? attributes[0]?.handle ?? "";
                    set({ sections: [...draft.sections, sec] });
                    setOpenKey(sec.key);
                  }}
                  className="flex flex-col items-start gap-0"
                >
                  <span className="txt-compact-small-plus">{t(`storefrontNav.columns.presets.${p}.title`)}</span>
                  <span className="text-ui-fg-subtle txt-compact-xsmall">{t(`storefrontNav.columns.presets.${p}.body`)}</span>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu>
        </div>
        <div className="flex flex-col gap-2 px-4 pb-4">
          {draft.sections.length === 0 && (
            <Text size="xsmall" className="text-ui-fg-subtle">
              {category.subcategories.length > 0 ? t("storefrontNav.columns.fallback") : t("storefrontNav.columns.emptyHint")}
            </Text>
          )}
          {draft.sections.map((sec, index) => (
            <ColumnCard
              key={sec.key}
              section={sec}
              open={openKey === sec.key}
              isFirst={index === 0}
              isLast={index === draft.sections.length - 1}
              subcategories={category.subcategories}
              brands={brands}
              attributes={attributes}
              onToggle={() => setOpenKey(openKey === sec.key ? null : sec.key)}
              onChange={(next) => set({ sections: draft.sections.map((s) => (s.key === sec.key ? next : s)) })}
              onMove={(delta) => moveSection(index, delta)}
              onRemove={() => set({ sections: draft.sections.filter((s) => s.key !== sec.key) })}
            />
          ))}
        </div>
      </Card>
    </div>
  );
};
