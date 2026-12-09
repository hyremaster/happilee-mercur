import {
  BrandDTO,
  ProductRailSort,
  ProductRailSource,
  StorefrontSectionDTO,
  StorefrontSectionType,
} from "@mercurjs/types";
import {
  Badge,
  Button,
  Container,
  Heading,
  Input,
  Label,
  Select,
  Switch,
  Text,
  toast,
} from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchQuery } from "@lib/client";

type VendorPageSectionsResponse = {
  page_slug: string;
  sections: StorefrontSectionDTO[];
};

type CategoryOption = { id: string; name: string; handle: string };
type CollectionOption = { id: string; title: string; handle: string };
type TagOption = { id: string; value: string };
type AttributeOption = { id: string; name: string; handle: string };

type SectionFormState = {
  id?: string;
  type: StorefrontSectionType;
  title: string;
  subtitle: string;
  see_all_url: string;
  is_active: boolean;
  starts_at: string;
  ends_at: string;
  // Banner config
  image_url: string;
  mobile_image_url: string;
  cta_label: string;
  cta_url: string;
  accent_tint: string;
  badge_text: string;
  // Category / Attribute / Brand tiles config
  limit: string;
  only_home_tiles: boolean;
  featured_only: boolean;
  attribute_handle: string;
  attribute_value: string;
  // Product rail config
  source: ProductRailSource;
  category_id: string;
  collection_id: string;
  tag_id: string;
  brand_id: string;
  product_ids_csv: string;
  sort: ProductRailSort;
  show_countdown: boolean;
};

const emptyForm = (): SectionFormState => ({
  type: StorefrontSectionType.PRODUCT_RAIL,
  title: "",
  subtitle: "",
  see_all_url: "",
  is_active: true,
  starts_at: "",
  ends_at: "",
  image_url: "",
  mobile_image_url: "",
  cta_label: "",
  cta_url: "",
  accent_tint: "",
  badge_text: "",
  limit: "12",
  only_home_tiles: true,
  featured_only: true,
  attribute_handle: "",
  attribute_value: "",
  source: ProductRailSource.CATEGORY,
  category_id: "",
  collection_id: "",
  tag_id: "",
  brand_id: "",
  product_ids_csv: "",
  sort: ProductRailSort.DEFAULT,
  show_countdown: false,
});

function toDateTimeLocal(raw: Date | string | null | undefined): string {
  if (!raw) return "";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function sectionToForm(sec: StorefrontSectionDTO): SectionFormState {
  const cfg = (sec.config ?? {}) as Record<string, unknown>;
  return {
    id: sec.id,
    type: sec.type,
    title: sec.title ?? "",
    subtitle: sec.subtitle ?? "",
    see_all_url: sec.see_all_url ?? "",
    is_active: sec.is_active,
    starts_at: toDateTimeLocal(sec.starts_at),
    ends_at: toDateTimeLocal(sec.ends_at),
    image_url: String(cfg.image_url ?? ""),
    mobile_image_url: String(cfg.mobile_image_url ?? ""),
    cta_label: String(cfg.cta_label ?? ""),
    cta_url: String(cfg.cta_url ?? ""),
    accent_tint: String(cfg.accent_tint ?? ""),
    badge_text: String(cfg.badge_text ?? ""),
    limit: String(cfg.limit ?? 12),
    only_home_tiles: cfg.only_home_tiles !== false,
    featured_only: cfg.featured_only !== false,
    attribute_handle: String(cfg.attribute_handle ?? ""),
    attribute_value: String(cfg.attribute_value ?? ""),
    source: (cfg.source as ProductRailSource) ?? ProductRailSource.CATEGORY,
    category_id: String(cfg.category_id ?? ""),
    collection_id: String(cfg.collection_id ?? ""),
    tag_id: String(cfg.tag_id ?? ""),
    brand_id: String(cfg.brand_id ?? ""),
    product_ids_csv: Array.isArray(cfg.product_ids)
      ? (cfg.product_ids as string[]).join(", ")
      : "",
    sort: (cfg.sort as ProductRailSort) ?? ProductRailSort.DEFAULT,
    show_countdown: Boolean(cfg.show_countdown),
  };
}

function formToConfig(form: SectionFormState): Record<string, unknown> {
  const limit = Math.max(1, Math.min(50, Number(form.limit) || 12));
  switch (form.type) {
    case StorefrontSectionType.HERO_BANNER:
    case StorefrontSectionType.PROMO_BANNER:
      return {
        image_url: form.image_url.trim() || null,
        mobile_image_url: form.mobile_image_url.trim() || null,
        cta_label: form.cta_label.trim() || null,
        cta_url: form.cta_url.trim() || null,
        accent_tint: form.accent_tint.trim() || null,
        badge_text: form.badge_text.trim() || null,
      };
    case StorefrontSectionType.CATEGORY_TILES:
      return {
        limit,
        only_home_tiles: form.only_home_tiles,
      };
    case StorefrontSectionType.ATTRIBUTE_TILES:
      return {
        attribute_handle: form.attribute_handle.trim().toLowerCase(),
        limit,
      };
    case StorefrontSectionType.BRAND_STRIP:
      return {
        featured_only: form.featured_only,
        limit,
      };
    case StorefrontSectionType.PRODUCT_RAIL: {
      const cfg: Record<string, unknown> = {
        source: form.source,
        sort: form.sort,
        limit,
        show_countdown: form.show_countdown,
      };
      if (form.category_id.trim()) cfg.category_id = form.category_id.trim();
      if (form.collection_id.trim())
        cfg.collection_id = form.collection_id.trim();
      if (form.tag_id.trim()) cfg.tag_id = form.tag_id.trim();
      if (form.brand_id.trim()) cfg.brand_id = form.brand_id.trim();
      if (form.source === ProductRailSource.ATTRIBUTE) {
        if (form.attribute_handle.trim()) {
          cfg.attribute_handle = form.attribute_handle.trim().toLowerCase();
        }
        if (form.attribute_value.trim()) {
          cfg.attribute_value = form.attribute_value.trim();
        }
      }
      if (form.source === ProductRailSource.MANUAL) {
        cfg.product_ids = form.product_ids_csv
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      return cfg;
    }
    default:
      return {};
  }
}

export const PageSectionsManager = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [pageSlug, setPageSlug] = useState("home");
  const [slugDraft, setSlugDraft] = useState("home");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<SectionFormState>(emptyForm());

  const { data, isPending } = useQuery<VendorPageSectionsResponse>({
    queryKey: ["vendor-page-sections", pageSlug],
    queryFn: () =>
      fetchQuery(`/vendor/pages/${encodeURIComponent(pageSlug)}/sections`, {
        method: "GET",
      }),
  });

  const { data: categoriesData } = useQuery<{
    product_categories: CategoryOption[];
  }>({
    queryKey: ["vendor-categories-picker"],
    queryFn: () =>
      fetchQuery("/vendor/product-categories", {
        method: "GET",
        query: { limit: 200 },
      }),
  });

  const { data: collectionsData } = useQuery<{
    collections: CollectionOption[];
  }>({
    queryKey: ["vendor-collections-picker"],
    queryFn: () =>
      fetchQuery("/vendor/collections", {
        method: "GET",
        query: { limit: 200 },
      }),
  });

  const { data: tagsData } = useQuery<{ product_tags: TagOption[] }>({
    queryKey: ["vendor-tags-picker"],
    queryFn: () =>
      fetchQuery("/vendor/product-tags", {
        method: "GET",
        query: { limit: 200 },
      }),
  });

  const { data: brandsData } = useQuery<{ brands: BrandDTO[] }>({
    queryKey: ["vendor-brands", "page-picker"],
    queryFn: () =>
      fetchQuery("/vendor/brands", {
        method: "GET",
        query: { limit: 200 },
      }),
  });

  const { data: attrsData } = useQuery<{ attributes: AttributeOption[] }>({
    queryKey: ["vendor-attributes", "page-picker"],
    queryFn: () =>
      fetchQuery("/vendor/attributes", {
        method: "GET",
        query: { limit: 100 },
      }),
  });

  const sections = useMemo(() => data?.sections ?? [], [data?.sections]);
  const categories = categoriesData?.product_categories ?? [];
  const collections = collectionsData?.collections ?? [];
  const tags = tagsData?.product_tags ?? [];
  const brands = brandsData?.brands ?? [];
  const attributes = attrsData?.attributes ?? [];

  const saveMutation = useMutation({
    mutationFn: async (state: SectionFormState) => {
      const body = {
        type: state.type,
        title: state.title.trim() || null,
        subtitle: state.subtitle.trim() || null,
        see_all_url: state.see_all_url.trim() || null,
        is_active: state.is_active,
        starts_at: state.starts_at
          ? new Date(state.starts_at).toISOString()
          : null,
        ends_at: state.ends_at ? new Date(state.ends_at).toISOString() : null,
        config: formToConfig(state),
      };
      if (state.id) {
        return fetchQuery(
          `/vendor/pages/${encodeURIComponent(pageSlug)}/sections/${state.id}`,
          { method: "POST", body },
        );
      }
      return fetchQuery(
        `/vendor/pages/${encodeURIComponent(pageSlug)}/sections`,
        { method: "POST", body },
      );
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["vendor-page-sections", pageSlug],
      });
      toast.success(t("storefrontPages.saved"));
      setFormOpen(false);
      setForm(emptyForm());
    },
    onError: (err: Error) => {
      toast.error(err.message || t("storefrontPages.saveError"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (sectionId: string) =>
      fetchQuery(
        `/vendor/pages/${encodeURIComponent(pageSlug)}/sections/${sectionId}`,
        { method: "DELETE" },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["vendor-page-sections", pageSlug],
      });
      toast.success(t("storefrontPages.deleted"));
    },
    onError: (err: Error) => {
      toast.error(err.message || t("storefrontPages.deleteError"));
    },
  });

  const reorderMutation = useMutation({
    mutationFn: (sectionIds: string[]) =>
      fetchQuery(
        `/vendor/pages/${encodeURIComponent(pageSlug)}/sections/reorder`,
        { method: "POST", body: { section_ids: sectionIds } },
      ),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["vendor-page-sections", pageSlug],
      });
    },
    onError: (err: Error) => {
      toast.error(err.message || t("storefrontPages.reorderError"));
    },
  });

  const moveSection = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= sections.length) return;
    const ids = sections.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    reorderMutation.mutate(ids);
  };

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="divide-y p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div>
            <Heading level="h1">{t("storefrontPages.domain")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("storefrontPages.subtitle")}
            </Text>
          </div>
          <div className="flex items-center gap-2">
            <Input
              size="small"
              value={slugDraft}
              placeholder="home"
              onChange={(e) => setSlugDraft(e.target.value)}
            />
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                const next = slugDraft.trim().toLowerCase() || "home";
                setPageSlug(next);
                setFormOpen(false);
              }}
            >
              {t("storefrontPages.loadPage")}
            </Button>
            <Button
              size="small"
              onClick={() => {
                setForm(emptyForm());
                setFormOpen(true);
              }}
            >
              {t("storefrontPages.addSection")}
            </Button>
          </div>
        </div>

        {formOpen && (
          <div className="bg-ui-bg-subtle flex flex-col gap-4 px-6 py-4">
            <div className="flex items-center justify-between">
              <Heading level="h2">
                {form.id
                  ? t("storefrontPages.editSection")
                  : t("storefrontPages.createSection")}
              </Heading>
              <Button
                size="small"
                variant="transparent"
                onClick={() => {
                  setFormOpen(false);
                  setForm(emptyForm());
                }}
              >
                {t("actions.cancel")}
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="flex flex-col gap-1">
                <Label size="small" weight="plus">
                  {t("storefrontPages.fields.type")}
                </Label>
                <Select
                  size="small"
                  value={form.type}
                  onValueChange={(v) =>
                    setForm({ ...form, type: v as StorefrontSectionType })
                  }
                >
                  <Select.Trigger>
                    <Select.Value />
                  </Select.Trigger>
                  <Select.Content>
                    <Select.Item value={StorefrontSectionType.HERO_BANNER}>
                      {t("storefrontPages.types.hero_banner")}
                    </Select.Item>
                    <Select.Item value={StorefrontSectionType.PROMO_BANNER}>
                      {t("storefrontPages.types.promo_banner")}
                    </Select.Item>
                    <Select.Item value={StorefrontSectionType.CATEGORY_TILES}>
                      {t("storefrontPages.types.category_tiles")}
                    </Select.Item>
                    <Select.Item value={StorefrontSectionType.ATTRIBUTE_TILES}>
                      {t("storefrontPages.types.attribute_tiles")}
                    </Select.Item>
                    <Select.Item value={StorefrontSectionType.BRAND_STRIP}>
                      {t("storefrontPages.types.brand_strip")}
                    </Select.Item>
                    <Select.Item value={StorefrontSectionType.PRODUCT_RAIL}>
                      {t("storefrontPages.types.product_rail")}
                    </Select.Item>
                  </Select.Content>
                </Select>
              </div>

              <div className="flex flex-col gap-1">
                <Label size="small" weight="plus">
                  {t("storefrontPages.fields.title")}
                </Label>
                <Input
                  size="small"
                  placeholder="Bestsellers in Beauty"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>

              <div className="flex flex-col gap-1">
                <Label size="small" weight="plus">
                  {t("storefrontPages.fields.seeAllUrl")}
                </Label>
                <Input
                  size="small"
                  placeholder="/c/beauty"
                  value={form.see_all_url}
                  onChange={(e) =>
                    setForm({ ...form, see_all_url: e.target.value })
                  }
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="flex flex-col gap-1">
                <Label size="small" weight="plus">
                  {t("storefrontPages.fields.subtitle")}
                </Label>
                <Input
                  size="small"
                  value={form.subtitle}
                  onChange={(e) =>
                    setForm({ ...form, subtitle: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label size="small" weight="plus">
                  {t("storefrontPages.fields.startsAt")}
                </Label>
                <Input
                  size="small"
                  type="datetime-local"
                  value={form.starts_at}
                  onChange={(e) =>
                    setForm({ ...form, starts_at: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label size="small" weight="plus">
                  {t("storefrontPages.fields.endsAt")}
                </Label>
                <Input
                  size="small"
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) =>
                    setForm({ ...form, ends_at: e.target.value })
                  }
                />
              </div>
            </div>

            {(form.type === StorefrontSectionType.HERO_BANNER ||
              form.type === StorefrontSectionType.PROMO_BANNER) && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.imageUrl")}
                  </Label>
                  <Input
                    size="small"
                    placeholder="https://..."
                    value={form.image_url}
                    onChange={(e) =>
                      setForm({ ...form, image_url: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.mobileImageUrl")}
                  </Label>
                  <Input
                    size="small"
                    placeholder="https://..."
                    value={form.mobile_image_url}
                    onChange={(e) =>
                      setForm({ ...form, mobile_image_url: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.accentTint")}
                  </Label>
                  <Input
                    size="small"
                    placeholder="#FEF9C3"
                    value={form.accent_tint}
                    onChange={(e) =>
                      setForm({ ...form, accent_tint: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.ctaLabel")}
                  </Label>
                  <Input
                    size="small"
                    placeholder="Shop now"
                    value={form.cta_label}
                    onChange={(e) =>
                      setForm({ ...form, cta_label: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.ctaUrl")}
                  </Label>
                  <Input
                    size="small"
                    placeholder="/c/beauty"
                    value={form.cta_url}
                    onChange={(e) =>
                      setForm({ ...form, cta_url: e.target.value })
                    }
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.badgeText")}
                  </Label>
                  <Input
                    size="small"
                    placeholder="Seasonal"
                    value={form.badge_text}
                    onChange={(e) =>
                      setForm({ ...form, badge_text: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            {form.type === StorefrontSectionType.CATEGORY_TILES && (
              <div className="flex flex-wrap items-center gap-6">
                <div className="w-32">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.limit")}
                  </Label>
                  <Input
                    size="small"
                    type="number"
                    min={1}
                    max={50}
                    value={form.limit}
                    onChange={(e) =>
                      setForm({ ...form, limit: e.target.value })
                    }
                  />
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <Switch
                    checked={form.only_home_tiles}
                    onCheckedChange={(v) =>
                      setForm({ ...form, only_home_tiles: v })
                    }
                  />
                  <Label size="small">
                    {t("storefrontPages.fields.onlyHomeTiles")}
                  </Label>
                </div>
              </div>
            )}

            {form.type === StorefrontSectionType.ATTRIBUTE_TILES && (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.attributeHandle")}
                  </Label>
                  <Select
                    size="small"
                    value={form.attribute_handle}
                    onValueChange={(v) =>
                      setForm({ ...form, attribute_handle: v })
                    }
                  >
                    <Select.Trigger>
                      <Select.Value
                        placeholder={t("storefrontPages.selectAttribute")}
                      />
                    </Select.Trigger>
                    <Select.Content>
                      {attributes.map((a) => (
                        <Select.Item key={a.id} value={a.handle}>
                          {a.name} ({a.handle})
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
                <div className="flex flex-col gap-1">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.limit")}
                  </Label>
                  <Input
                    size="small"
                    type="number"
                    min={1}
                    max={50}
                    value={form.limit}
                    onChange={(e) =>
                      setForm({ ...form, limit: e.target.value })
                    }
                  />
                </div>
              </div>
            )}

            {form.type === StorefrontSectionType.BRAND_STRIP && (
              <div className="flex flex-wrap items-center gap-6">
                <div className="w-32">
                  <Label size="small" weight="plus">
                    {t("storefrontPages.fields.limit")}
                  </Label>
                  <Input
                    size="small"
                    type="number"
                    min={1}
                    max={50}
                    value={form.limit}
                    onChange={(e) =>
                      setForm({ ...form, limit: e.target.value })
                    }
                  />
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <Switch
                    checked={form.featured_only}
                    onCheckedChange={(v) =>
                      setForm({ ...form, featured_only: v })
                    }
                  />
                  <Label size="small">
                    {t("storefrontPages.fields.featuredOnly")}
                  </Label>
                </div>
              </div>
            )}

            {form.type === StorefrontSectionType.PRODUCT_RAIL && (
              <div className="flex flex-col gap-3">
                <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
                  <div className="flex flex-col gap-1">
                    <Label size="small" weight="plus">
                      {t("storefrontPages.fields.source")}
                    </Label>
                    <Select
                      size="small"
                      value={form.source}
                      onValueChange={(v) =>
                        setForm({ ...form, source: v as ProductRailSource })
                      }
                    >
                      <Select.Trigger>
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        <Select.Item value={ProductRailSource.CATEGORY}>
                          {t("storefrontPages.sources.category")}
                        </Select.Item>
                        <Select.Item value={ProductRailSource.COLLECTION}>
                          {t("storefrontPages.sources.collection")}
                        </Select.Item>
                        <Select.Item value={ProductRailSource.TAG}>
                          {t("storefrontPages.sources.tag")}
                        </Select.Item>
                        <Select.Item value={ProductRailSource.BRAND}>
                          {t("storefrontPages.sources.brand")}
                        </Select.Item>
                        <Select.Item value={ProductRailSource.ATTRIBUTE}>
                          {t("storefrontPages.sources.attribute")}
                        </Select.Item>
                        <Select.Item value={ProductRailSource.MANUAL}>
                          {t("storefrontPages.sources.manual")}
                        </Select.Item>
                        <Select.Item value={ProductRailSource.BUY_AGAIN}>
                          {t("storefrontPages.sources.buy_again")}
                        </Select.Item>
                      </Select.Content>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label size="small" weight="plus">
                      {t("storefrontPages.fields.sort")}
                    </Label>
                    <Select
                      size="small"
                      value={form.sort}
                      onValueChange={(v) =>
                        setForm({ ...form, sort: v as ProductRailSort })
                      }
                    >
                      <Select.Trigger>
                        <Select.Value />
                      </Select.Trigger>
                      <Select.Content>
                        <Select.Item value={ProductRailSort.DEFAULT}>
                          {t("storefrontPages.sorts.default")}
                        </Select.Item>
                        <Select.Item value={ProductRailSort.NEWEST}>
                          {t("storefrontPages.sorts.newest")}
                        </Select.Item>
                        <Select.Item value={ProductRailSort.PRICE_ASC}>
                          {t("storefrontPages.sorts.price_asc")}
                        </Select.Item>
                        <Select.Item value={ProductRailSort.PRICE_DESC}>
                          {t("storefrontPages.sorts.price_desc")}
                        </Select.Item>
                        <Select.Item value={ProductRailSort.DISCOUNT}>
                          {t("storefrontPages.sorts.discount")}
                        </Select.Item>
                      </Select.Content>
                    </Select>
                  </div>

                  <div className="flex flex-col gap-1">
                    <Label size="small" weight="plus">
                      {t("storefrontPages.fields.limit")}
                    </Label>
                    <Input
                      size="small"
                      type="number"
                      min={1}
                      max={50}
                      value={form.limit}
                      onChange={(e) =>
                        setForm({ ...form, limit: e.target.value })
                      }
                    />
                  </div>

                  <div className="flex items-end pb-1">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={form.show_countdown}
                        onCheckedChange={(v) =>
                          setForm({ ...form, show_countdown: v })
                        }
                      />
                      <Label size="small">
                        {t("storefrontPages.fields.showCountdown")}
                      </Label>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  {form.source === ProductRailSource.CATEGORY && (
                    <>
                      <div className="flex flex-col gap-1">
                        <Label size="small" weight="plus">
                          {t("storefrontPages.fields.category")}
                        </Label>
                        <Select
                          size="small"
                          value={form.category_id}
                          onValueChange={(v) =>
                            setForm({ ...form, category_id: v })
                          }
                        >
                          <Select.Trigger>
                            <Select.Value
                              placeholder={t("storefrontPages.selectCategory")}
                            />
                          </Select.Trigger>
                          <Select.Content>
                            {categories.map((c) => (
                              <Select.Item key={c.id} value={c.id}>
                                {c.name}
                              </Select.Item>
                            ))}
                          </Select.Content>
                        </Select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label size="small" weight="plus">
                          {t("storefrontPages.fields.optionalTag")}
                        </Label>
                        <Select
                          size="small"
                          value={form.tag_id || "__none__"}
                          onValueChange={(v) =>
                            setForm({
                              ...form,
                              tag_id: v === "__none__" ? "" : v,
                            })
                          }
                        >
                          <Select.Trigger>
                            <Select.Value />
                          </Select.Trigger>
                          <Select.Content>
                            <Select.Item value="__none__">—</Select.Item>
                            {tags.map((tg) => (
                              <Select.Item key={tg.id} value={tg.id}>
                                {tg.value}
                              </Select.Item>
                            ))}
                          </Select.Content>
                        </Select>
                      </div>
                    </>
                  )}

                  {form.source === ProductRailSource.COLLECTION && (
                    <div className="flex flex-col gap-1">
                      <Label size="small" weight="plus">
                        {t("storefrontPages.fields.collection")}
                      </Label>
                      <Select
                        size="small"
                        value={form.collection_id}
                        onValueChange={(v) =>
                          setForm({ ...form, collection_id: v })
                        }
                      >
                        <Select.Trigger>
                          <Select.Value
                            placeholder={t("storefrontPages.selectCollection")}
                          />
                        </Select.Trigger>
                        <Select.Content>
                          {collections.map((col) => (
                            <Select.Item key={col.id} value={col.id}>
                              {col.title}
                            </Select.Item>
                          ))}
                        </Select.Content>
                      </Select>
                    </div>
                  )}

                  {form.source === ProductRailSource.TAG && (
                    <div className="flex flex-col gap-1">
                      <Label size="small" weight="plus">
                        {t("storefrontPages.fields.tag")}
                      </Label>
                      <Select
                        size="small"
                        value={form.tag_id}
                        onValueChange={(v) => setForm({ ...form, tag_id: v })}
                      >
                        <Select.Trigger>
                          <Select.Value
                            placeholder={t("storefrontPages.selectTag")}
                          />
                        </Select.Trigger>
                        <Select.Content>
                          {tags.map((tg) => (
                            <Select.Item key={tg.id} value={tg.id}>
                              {tg.value}
                            </Select.Item>
                          ))}
                        </Select.Content>
                      </Select>
                    </div>
                  )}

                  {form.source === ProductRailSource.BRAND && (
                    <div className="flex flex-col gap-1">
                      <Label size="small" weight="plus">
                        {t("storefrontPages.fields.brand")}
                      </Label>
                      <Select
                        size="small"
                        value={form.brand_id}
                        onValueChange={(v) => setForm({ ...form, brand_id: v })}
                      >
                        <Select.Trigger>
                          <Select.Value
                            placeholder={t("storefrontPages.selectBrand")}
                          />
                        </Select.Trigger>
                        <Select.Content>
                          {brands.map((b) => (
                            <Select.Item key={b.id} value={b.id}>
                              {b.name}
                            </Select.Item>
                          ))}
                        </Select.Content>
                      </Select>
                    </div>
                  )}

                  {form.source === ProductRailSource.ATTRIBUTE && (
                    <>
                      <div className="flex flex-col gap-1">
                        <Label size="small" weight="plus">
                          {t("storefrontPages.fields.attributeHandle")}
                        </Label>
                        <Select
                          size="small"
                          value={form.attribute_handle}
                          onValueChange={(v) =>
                            setForm({ ...form, attribute_handle: v })
                          }
                        >
                          <Select.Trigger>
                            <Select.Value
                              placeholder={t("storefrontPages.selectAttribute")}
                            />
                          </Select.Trigger>
                          <Select.Content>
                            {attributes.map((a) => (
                              <Select.Item key={a.id} value={a.handle}>
                                {a.name} ({a.handle})
                              </Select.Item>
                            ))}
                          </Select.Content>
                        </Select>
                      </div>
                      <div className="flex flex-col gap-1">
                        <Label size="small" weight="plus">
                          {t("storefrontPages.fields.attributeValue")}
                        </Label>
                        <Input
                          size="small"
                          placeholder="acne-oily-skin"
                          value={form.attribute_value}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              attribute_value: e.target.value,
                            })
                          }
                        />
                      </div>
                    </>
                  )}

                  {form.source === ProductRailSource.MANUAL && (
                    <div className="flex flex-col gap-1 md:col-span-3">
                      <Label size="small" weight="plus">
                        {t("storefrontPages.fields.productIds")}
                      </Label>
                      <Input
                        size="small"
                        placeholder="prod_01..., prod_02..."
                        value={form.product_ids_csv}
                        onChange={(e) =>
                          setForm({ ...form, product_ids_csv: e.target.value })
                        }
                      />
                    </div>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <div className="flex items-center gap-2">
                <Switch
                  checked={form.is_active}
                  onCheckedChange={(v) => setForm({ ...form, is_active: v })}
                />
                <Label size="small">{t("storefrontPages.fields.active")}</Label>
              </div>
              <div className="flex gap-2">
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => {
                    setFormOpen(false);
                    setForm(emptyForm());
                  }}
                >
                  {t("actions.cancel")}
                </Button>
                <Button
                  size="small"
                  isLoading={saveMutation.isPending}
                  onClick={() => saveMutation.mutate(form)}
                >
                  {t("actions.save")}
                </Button>
              </div>
            </div>
          </div>
        )}

        <div className="divide-y px-6">
          {isPending ? (
            <div className="py-4">
              <Text size="small" className="text-ui-fg-subtle">
                {t("general.loading")}
              </Text>
            </div>
          ) : sections.length === 0 ? (
            <div className="py-4">
              <Text size="small" className="text-ui-fg-subtle">
                {t("storefrontPages.empty", { slug: pageSlug })}
              </Text>
            </div>
          ) : (
            sections.map((sec, idx) => (
              <div
                key={sec.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2">
                    <Text size="small" weight="plus">
                      {sec.title || t(`storefrontPages.types.${sec.type}`)}
                    </Text>
                    <Badge size="2xsmall" color="blue">
                      {t(`storefrontPages.types.${sec.type}`)}
                    </Badge>
                    <Badge
                      size="2xsmall"
                      color={sec.is_active ? "green" : "grey"}
                    >
                      {sec.is_active
                        ? t("statuses.active")
                        : t("statuses.inactive")}
                    </Badge>
                  </div>
                  {(sec.subtitle || sec.see_all_url) && (
                    <Text size="xsmall" className="text-ui-fg-subtle">
                      {[sec.subtitle, sec.see_all_url]
                        .filter(Boolean)
                        .join(" · ")}
                    </Text>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    size="small"
                    variant="transparent"
                    disabled={idx === 0 || reorderMutation.isPending}
                    onClick={() => moveSection(idx, -1)}
                  >
                    ↑
                  </Button>
                  <Button
                    size="small"
                    variant="transparent"
                    disabled={
                      idx === sections.length - 1 || reorderMutation.isPending
                    }
                    onClick={() => moveSection(idx, 1)}
                  >
                    ↓
                  </Button>
                  <Button
                    size="small"
                    variant="secondary"
                    onClick={() => {
                      setForm(sectionToForm(sec));
                      setFormOpen(true);
                    }}
                  >
                    {t("actions.edit")}
                  </Button>
                  <Button
                    size="small"
                    variant="danger"
                    isLoading={deleteMutation.isPending}
                    onClick={() => deleteMutation.mutate(sec.id)}
                  >
                    {t("actions.delete")}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Container>
    </div>
  );
};
