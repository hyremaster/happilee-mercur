import { ProductRailSource, StorefrontSectionType } from "@mercurjs/types";
import { Input, Label, Text, clx } from "@medusajs/ui";
import { useId, type ReactElement } from "react";
import { useTranslation } from "react-i18next";

import { ImageUploadField } from "../../navigation/_components/image-upload-field";
import { Card, ChoiceCards, CountStepper, PickSelect, PickedList, type PickOption } from "./fields";
import { ProductPicker } from "./product-picker";
import { SHELF_SORTS, SHELF_SOURCES, type LinkType, type PickerRefs, type SectionDraft } from "./section-draft";

export type FieldsProps = {
  draft: SectionDraft;
  set: (patch: Partial<SectionDraft>) => void;
  refs: PickerRefs;
};

const SWATCHES = [
  { hex: "#FCE7F3", name: "Rose" },
  { hex: "#E0F2FE", name: "Sky" },
  { hex: "#DCFCE7", name: "Mint" },
  { hex: "#FEF3C7", name: "Sand" },
  { hex: "#EDE9FE", name: "Lilac" },
  { hex: "#F4F4F5", name: "Grey" },
];

const categoryOptions = (refs: PickerRefs, topOnly = false): PickOption[] => {
  const parents = new Map(refs.categories.filter((c) => !c.parent_handle).map((c) => [c.handle, c.name]));
  return refs.categories
    .filter((c) => !topOnly || !c.parent_handle)
    .map((c) => ({ id: c.id, label: c.parent_handle ? `${parents.get(c.parent_handle) ?? c.parent_handle} › ${c.name}` : c.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
};
const brandOptions = (refs: PickerRefs): PickOption[] => refs.brands.map((b) => ({ id: b.id, label: b.name }));
const tagOptions = (refs: PickerRefs): PickOption[] => refs.tags.map((t) => ({ id: t.id, label: t.value }));
const attributeOptions = (refs: PickerRefs): PickOption[] => refs.attributes.map((a) => ({ id: a.handle, label: a.name }));
const valuesOf = (refs: PickerRefs, handle: string) =>
  [...(refs.attributes.find((a) => a.handle === handle)?.possible_values ?? [])].sort((a, b) => a.rank - b.rank);

export const BannerFields = ({ draft, set, refs }: FieldsProps) => {
  const { t } = useTranslation();
  const uid = useId();
  const customAccent = draft.accent_tint && !SWATCHES.some((s) => s.hex.toLowerCase() === draft.accent_tint.toLowerCase());
  const linkTypes: { value: LinkType; label: string }[] = [
    { value: "none", label: t("storefrontPages.banner.opensNone") },
    { value: "category", label: t("storefrontPages.banner.opensCategory") },
    { value: "brand", label: t("storefrontPages.banner.opensBrand") },
    { value: "url", label: t("storefrontPages.banner.opensUrl") },
  ];

  return (
    <Card title={t("storefrontPages.banner.title")} hint={t("storefrontPages.banner.hint")}>
      <div className="flex flex-wrap gap-6">
        <ImageUploadField
          label={t("storefrontPages.banner.desktop")}
          value={draft.image_url}
          onChange={(url) => set({ image_url: url })}
          sizeHint={t("storefrontPages.banner.desktopSize")}
          shape="wide"
          background={draft.accent_tint}
          testId="page-banner-image"
        />
        <ImageUploadField
          label={t("storefrontPages.banner.mobile")}
          value={draft.mobile_image_url}
          onChange={(url) => set({ mobile_image_url: url })}
          sizeHint={t("storefrontPages.banner.mobileSize")}
          shape="square"
          background={draft.accent_tint}
          optional
          testId="page-banner-mobile-image"
        />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <Label size="small" weight="plus" htmlFor={`${uid}-cta`}>
            {t("storefrontPages.banner.button")}
          </Label>
          <Input id={`${uid}-cta`} value={draft.cta_label} maxLength={120} placeholder={t("storefrontPages.banner.buttonPlaceholder")} onChange={(e) => set({ cta_label: e.target.value })} />
        </div>
        <PickSelect
          id={`${uid}-opens`}
          label={t("storefrontPages.banner.opens")}
          value={draft.link.type}
          placeholder={t("storefrontPages.banner.opensNone")}
          options={linkTypes.map((l) => ({ id: l.value, label: l.label }))}
          onChange={(type) => set({ link: { type: type as LinkType, value: "" } })}
        />
        {draft.link.type === "category" && (
          <PickSelect
            id={`${uid}-link-cat`}
            label={t("storefrontPages.banner.opensCategory")}
            value={draft.link.value}
            placeholder={t("storefrontPages.banner.pickCategory")}
            options={categoryOptions(refs)}
            onChange={(value) => set({ link: { type: "category", value } })}
          />
        )}
        {draft.link.type === "brand" && (
          <PickSelect
            id={`${uid}-link-brand`}
            label={t("storefrontPages.banner.opensBrand")}
            value={draft.link.value}
            placeholder={t("storefrontPages.banner.pickBrand")}
            options={brandOptions(refs)}
            onChange={(value) => set({ link: { type: "brand", value } })}
          />
        )}
        {draft.link.type === "url" && (
          <div className="flex flex-col gap-1.5">
            <Label size="small" weight="plus" htmlFor={`${uid}-url`}>
              {t("storefrontPages.banner.url")}
            </Label>
            <Input id={`${uid}-url`} value={draft.link.value} maxLength={500} placeholder={t("storefrontPages.banner.urlPlaceholder")} onChange={(e) => set({ link: { type: "url", value: e.target.value } })} />
          </div>
        )}
        <div className="flex flex-col gap-1.5">
          <Label size="small" weight="plus" htmlFor={`${uid}-badge`}>
            {t("storefrontPages.banner.badge")} <span className="text-ui-fg-muted font-normal">{t("storefrontNav.optional")}</span>
          </Label>
          <Input id={`${uid}-badge`} value={draft.badge_text} maxLength={80} placeholder={t("storefrontPages.banner.badgePlaceholder")} onChange={(e) => set({ badge_text: e.target.value })} />
        </div>
      </div>
      <div className="flex flex-col gap-1.5">
        <Text size="small" weight="plus">
          {t("storefrontPages.banner.colour")}
        </Text>
        <fieldset className="m-0 flex min-w-0 flex-wrap items-center gap-2 border-0 p-0">
          <legend className="sr-only">{t("storefrontPages.banner.colour")}</legend>
          {SWATCHES.map((s) => {
            const on = draft.accent_tint.toLowerCase() === s.hex.toLowerCase();
            return (
              <button
                key={s.hex}
                type="button"
                aria-pressed={on}
                aria-label={s.name}
                onClick={() => set({ accent_tint: on ? "" : s.hex })}
                className={clx("border-ui-border-base size-8 rounded-full border outline-none focus-visible:shadow-borders-focus", on && "shadow-borders-interactive-with-active")}
                style={{ background: s.hex }}
              />
            );
          })}
          <label className={clx("border-ui-border-base txt-compact-xsmall flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-2", customAccent && "shadow-borders-interactive-with-active")}>
            <input
              type="color"
              value={customAccent ? draft.accent_tint : "#ffffff"}
              onChange={(e) => set({ accent_tint: e.target.value.toUpperCase() })}
              className="size-5 cursor-pointer rounded-full border-0 bg-transparent p-0"
              aria-label={t("storefrontPages.banner.custom")}
            />
            {t("storefrontPages.banner.custom")}
          </label>
        </fieldset>
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("storefrontPages.banner.colourHint")}
        </Text>
      </div>
    </Card>
  );
};

export const TilesFields = ({ draft, set, refs }: FieldsProps) => {
  const { t } = useTranslation();
  return (
    <Card title={t("storefrontPages.tiles.title")}>
      <ChoiceCards
        legend={t("storefrontPages.tiles.title")}
        value={draft.tiles_mode}
        onChange={(tiles_mode) => set({ tiles_mode })}
        testId="page-tiles-mode"
        options={[
          { value: "home", label: t("storefrontPages.tiles.home"), hint: t("storefrontPages.tiles.homeHint") },
          { value: "all", label: t("storefrontPages.tiles.all"), hint: t("storefrontPages.tiles.allHint") },
          { value: "pick", label: t("storefrontPages.tiles.pick"), hint: t("storefrontPages.tiles.pickHint") },
        ]}
      />
      {draft.tiles_mode === "pick" && (
        <PickedList picked={draft.category_ids} options={categoryOptions(refs)} onChange={(category_ids) => set({ category_ids })} addLabel={t("storefrontPages.tiles.add")} testId="page-tiles-picked" />
      )}
      <CountStepper value={draft.limit} onChange={(limit) => set({ limit })} testId="page-limit" />
    </Card>
  );
};

export const ConcernFields = ({ draft, set, refs }: FieldsProps) => {
  const { t } = useTranslation();
  const uid = useId();
  const values = valuesOf(refs, draft.attribute_handle);
  return (
    <Card title={t("storefrontPages.concern.title")}>
      <PickSelect
        id={`${uid}-filter`}
        label={t("storefrontPages.concern.filter")}
        value={draft.attribute_handle}
        placeholder={t("storefrontPages.concern.pickFilter")}
        options={attributeOptions(refs)}
        onChange={(attribute_handle) => set({ attribute_handle, possible_value_ids: [] })}
      />
      {draft.attribute_handle && values.length === 0 && (
        <Text size="small" className="text-ui-fg-subtle">
          {t("storefrontPages.concern.noValues")}
        </Text>
      )}
      {draft.attribute_handle && values.length > 0 && (
        <>
          <ChoiceCards
            legend={t("storefrontPages.concern.title")}
            value={draft.values_mode}
            onChange={(values_mode) => set({ values_mode })}
            testId="page-values-mode"
            options={[
              { value: "all", label: t("storefrontPages.concern.all"), hint: t("storefrontPages.concern.allHint") },
              { value: "pick", label: t("storefrontPages.concern.pick"), hint: t("storefrontPages.concern.pickHint") },
            ]}
          />
          {draft.values_mode === "pick" && (
            <PickedList
              picked={draft.possible_value_ids}
              options={values.map((v) => ({ id: v.id, label: v.value }))}
              onChange={(possible_value_ids) => set({ possible_value_ids })}
              addLabel={t("storefrontPages.concern.add")}
              testId="page-values-picked"
            />
          )}
        </>
      )}
      <CountStepper value={draft.limit} onChange={(limit) => set({ limit })} testId="page-limit" />
    </Card>
  );
};

export const BrandsFields = ({ draft, set, refs }: FieldsProps) => {
  const { t } = useTranslation();
  return (
    <Card title={t("storefrontPages.brands.title")}>
      <ChoiceCards
        legend={t("storefrontPages.brands.title")}
        value={draft.brands_mode}
        onChange={(brands_mode) => set({ brands_mode })}
        testId="page-brands-mode"
        options={[
          { value: "featured", label: t("storefrontPages.brands.featured"), hint: t("storefrontPages.brands.featuredHint") },
          { value: "all", label: t("storefrontPages.brands.all"), hint: t("storefrontPages.brands.allHint") },
          { value: "pick", label: t("storefrontPages.brands.pick"), hint: t("storefrontPages.brands.pickHint") },
        ]}
      />
      {draft.brands_mode === "pick" && (
        <PickedList picked={draft.brand_ids} options={brandOptions(refs)} onChange={(brand_ids) => set({ brand_ids })} addLabel={t("storefrontPages.brands.add")} testId="page-brands-picked" />
      )}
      <CountStepper value={draft.limit} onChange={(limit) => set({ limit })} testId="page-limit" />
    </Card>
  );
};

export const ShelfFields = ({ draft, set, refs }: FieldsProps) => {
  const { t } = useTranslation();
  const uid = useId();
  const sources = draft.source === ProductRailSource.COLLECTION ? [...SHELF_SOURCES, ProductRailSource.COLLECTION] : SHELF_SOURCES;
  const values = valuesOf(refs, draft.attribute_handle);
  const anyTag = "__any__";

  return (
    <Card title={t("storefrontPages.shelf.title")}>
      <fieldset className="m-0 flex min-w-0 flex-wrap gap-1.5 border-0 p-0" data-testid="page-shelf-source">
        <legend className="sr-only">{t("storefrontPages.shelf.title")}</legend>
        {sources.map((s) => {
          const on = s === draft.source;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={on}
              onClick={() => set({ source: s })}
              className={clx(
                "txt-compact-small-plus h-8 rounded-full border px-3 outline-none focus-visible:shadow-borders-focus",
                on ? "bg-ui-button-inverted text-ui-fg-on-inverted border-transparent" : "border-ui-border-base hover:bg-ui-bg-base-hover"
              )}
              data-testid={`page-shelf-source-${s}`}
            >
              {t(`storefrontPages.shelf.sources.${s}`)}
            </button>
          );
        })}
      </fieldset>
      <Text size="xsmall" className="text-ui-fg-subtle -mt-2">
        {t(`storefrontPages.shelf.sourceHelp.${draft.source}`)}
      </Text>

      {draft.source === ProductRailSource.CATEGORY && (
        <PickSelect id={`${uid}-cat`} label={t("storefrontPages.shelf.category")} value={draft.category_id} placeholder={t("storefrontPages.banner.pickCategory")} options={categoryOptions(refs)} onChange={(category_id) => set({ category_id })} />
      )}
      {draft.source === ProductRailSource.BRAND && (
        <PickSelect id={`${uid}-brand`} label={t("storefrontPages.shelf.brand")} value={draft.brand_id} placeholder={t("storefrontPages.banner.pickBrand")} options={brandOptions(refs)} onChange={(brand_id) => set({ brand_id })} />
      )}
      {(draft.source === ProductRailSource.CATEGORY || draft.source === ProductRailSource.BRAND) && refs.tags.length > 0 && (
        <PickSelect
          id={`${uid}-only-tag`}
          label={t("storefrontPages.shelf.onlyTag")}
          value={draft.tag_id || anyTag}
          placeholder={t("storefrontPages.shelf.anyTag")}
          options={[{ id: anyTag, label: t("storefrontPages.shelf.anyTag") }, ...tagOptions(refs)]}
          onChange={(id) => set({ tag_id: id === anyTag ? "" : id })}
        />
      )}
      {draft.source === ProductRailSource.TAG && (
        <PickSelect id={`${uid}-tag`} label={t("storefrontPages.shelf.tag")} value={draft.tag_id} placeholder={t("storefrontPages.shelf.tag")} options={tagOptions(refs)} onChange={(tag_id) => set({ tag_id })} />
      )}
      {draft.source === ProductRailSource.COLLECTION && (
        <Text size="small" className="text-ui-fg-subtle">
          {t("storefrontPages.shelf.collection")}: {draft.collection_id || "—"}
        </Text>
      )}
      {draft.source === ProductRailSource.ATTRIBUTE && (
        <div className="flex flex-wrap gap-4">
          <PickSelect
            id={`${uid}-attr`}
            label={t("storefrontPages.shelf.filter")}
            value={draft.attribute_handle}
            placeholder={t("storefrontPages.concern.pickFilter")}
            options={attributeOptions(refs)}
            onChange={(attribute_handle) => set({ attribute_handle, attribute_value: "" })}
          />
          {draft.attribute_handle && (
            <PickSelect
              id={`${uid}-attr-value`}
              label={t("storefrontPages.shelf.value")}
              value={draft.attribute_value}
              placeholder={t("storefrontPages.shelf.pickValue")}
              options={values.map((v) => ({ id: v.value, label: v.value }))}
              onChange={(attribute_value) => set({ attribute_value })}
            />
          )}
        </div>
      )}
      {draft.source === ProductRailSource.MANUAL && <ProductPicker value={draft.product_ids} onChange={(product_ids) => set({ product_ids })} />}

      <div className="flex flex-wrap items-end gap-6">
        {draft.source !== ProductRailSource.MANUAL && draft.source !== ProductRailSource.BUY_AGAIN && (
          <PickSelect
            id={`${uid}-sort`}
            label={t("storefrontPages.shelf.order")}
            value={draft.sort}
            placeholder={t("storefrontPages.shelf.sorts.default")}
            options={SHELF_SORTS.map((s) => ({ id: s, label: t(`storefrontPages.shelf.sorts.${s}`) }))}
            onChange={(sort) => set({ sort: sort as SectionDraft["sort"] })}
          />
        )}
        <CountStepper value={draft.limit} onChange={(limit) => set({ limit })} testId="page-limit" />
      </div>
    </Card>
  );
};

export const TYPE_FIELDS: Record<StorefrontSectionType, (props: FieldsProps) => ReactElement> = {
  [StorefrontSectionType.HERO_BANNER]: BannerFields,
  [StorefrontSectionType.PROMO_BANNER]: BannerFields,
  [StorefrontSectionType.CATEGORY_TILES]: TilesFields,
  [StorefrontSectionType.ATTRIBUTE_TILES]: ConcernFields,
  [StorefrontSectionType.BRAND_STRIP]: BrandsFields,
  [StorefrontSectionType.PRODUCT_RAIL]: ShelfFields,
};
