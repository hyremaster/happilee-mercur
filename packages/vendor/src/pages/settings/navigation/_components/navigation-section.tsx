import {
  BrandDTO,
  CategoryMerchandisingDTO,
  MegaMenuMode,
  MegaMenuSourceType,
  MegaMenuTargetType,
  StoreNavigationResponse,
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
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchQuery } from "@lib/client";

type VendorNavigationResponse = {
  configs: CategoryMerchandisingDTO[];
  navigation: StoreNavigationResponse;
};

type VendorAttributeRow = {
  id: string;
  name: string;
  handle: string;
  possible_values?: { id: string; value: string; rank: number }[];
};

type ItemDraft = {
  key: string;
  target_type: MegaMenuTargetType;
  target_id: string;
  label_override: string;
  href_override: string;
};

type SectionDraft = {
  key: string;
  title: string;
  source_type: MegaMenuSourceType;
  attribute_handle: string;
  mode: MegaMenuMode;
  max_items: string;
  show_view_all: boolean;
  is_active: boolean;
  items: ItemDraft[];
};

type CategoryDraft = {
  nav_label: string;
  show_in_nav: boolean;
  show_in_home_tiles: boolean;
  nav_rank: string;
  tile_image_url: string;
  mega_image_url: string;
  accent_tint: string;
  mega_cta_url: string;
  sections: SectionDraft[];
};

let uidSeq = 1;
const nextKey = (prefix: string) => `${prefix}-${uidSeq++}`;

function defaultTargetTypeForSource(
  source: MegaMenuSourceType,
): MegaMenuTargetType {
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

export const NavigationSection = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();

  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(
    null,
  );
  const [draft, setDraft] = useState<CategoryDraft | null>(null);

  const { data: navData, isPending } = useQuery<VendorNavigationResponse>({
    queryKey: ["vendor-navigation"],
    queryFn: () => fetchQuery("/vendor/navigation", { method: "GET" }),
  });

  const { data: brandsData } = useQuery<{ brands: BrandDTO[] }>({
    queryKey: ["vendor-brands", "nav-picker"],
    queryFn: () =>
      fetchQuery("/vendor/brands", {
        method: "GET",
        query: { limit: 200 },
      }),
  });

  const { data: attrsData } = useQuery<{ attributes: VendorAttributeRow[] }>({
    queryKey: ["vendor-attributes", "nav-picker"],
    queryFn: () =>
      fetchQuery("/vendor/attributes", {
        method: "GET",
        query: { limit: 100 },
      }),
  });

  const categories = useMemo(
    () => navData?.navigation?.categories ?? [],
    [navData?.navigation?.categories],
  );
  const configByCategoryId = useMemo(() => {
    const map = new Map<string, CategoryMerchandisingDTO>();
    for (const c of navData?.configs ?? []) {
      map.set(c.product_category_id, c);
    }
    return map;
  }, [navData?.configs]);

  const brands = brandsData?.brands ?? [];
  const attributes = attrsData?.attributes ?? [];

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId) ?? null,
    [categories, selectedCategoryId],
  );

  useEffect(() => {
    if (!selectedCategoryId && categories.length > 0) {
      setSelectedCategoryId(categories[0].id);
    }
  }, [categories, selectedCategoryId]);

  useEffect(() => {
    if (!selectedCategory) {
      setDraft(null);
      return;
    }
    const existing = configByCategoryId.get(selectedCategory.id);
    const rawSections = [...(existing?.sections ?? [])].sort(
      (a, b) => (a.rank ?? 0) - (b.rank ?? 0),
    );
    setDraft({
      nav_label: existing?.nav_label ?? selectedCategory.nav_label ?? "",
      show_in_nav: existing ? existing.show_in_nav : true,
      show_in_home_tiles: existing ? existing.show_in_home_tiles : true,
      nav_rank: String(existing?.nav_rank ?? selectedCategory.nav_rank ?? 0),
      tile_image_url: existing?.tile_image_url ?? "",
      mega_image_url: existing?.mega_image_url ?? "",
      accent_tint: existing?.accent_tint ?? "",
      mega_cta_url: existing?.mega_cta_url ?? "",
      sections: rawSections.map((sec) => ({
        key: sec.id || nextKey("sec"),
        title: sec.title,
        source_type: sec.source_type,
        attribute_handle: sec.attribute_handle ?? "",
        mode: sec.mode,
        max_items: String(sec.max_items ?? 8),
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
    });
  }, [selectedCategory, configByCategoryId]);

  const saveMutation = useMutation({
    mutationFn: async ({
      categoryId,
      value,
    }: {
      categoryId: string;
      value: CategoryDraft;
    }) => {
      const body = {
        nav_label: value.nav_label.trim() || null,
        show_in_nav: value.show_in_nav,
        show_in_home_tiles: value.show_in_home_tiles,
        nav_rank: Math.max(0, Number(value.nav_rank) || 0),
        tile_image_url: value.tile_image_url.trim() || null,
        mega_image_url: value.mega_image_url.trim() || null,
        accent_tint: value.accent_tint.trim() || null,
        mega_cta_url: value.mega_cta_url.trim() || null,
        sections: value.sections.map((sec, sIdx) => ({
          title: sec.title.trim() || "Section",
          source_type: sec.source_type,
          attribute_handle:
            sec.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES &&
            sec.attribute_handle.trim()
              ? sec.attribute_handle.trim().toLowerCase()
              : null,
          mode:
            sec.source_type === MegaMenuSourceType.CUSTOM_LINKS
              ? MegaMenuMode.CURATED
              : sec.mode,
          max_items: Math.max(1, Math.min(50, Number(sec.max_items) || 8)),
          show_view_all: sec.show_view_all,
          rank: sIdx,
          is_active: sec.is_active,
          items: sec.items
            .filter((it) =>
              it.target_type === MegaMenuTargetType.URL
                ? Boolean(it.href_override.trim())
                : Boolean(it.target_id.trim()),
            )
            .map((it, iIdx) => ({
              target_type: it.target_type,
              target_id:
                it.target_type === MegaMenuTargetType.URL
                  ? null
                  : it.target_id.trim(),
              label_override: it.label_override.trim() || null,
              href_override: it.href_override.trim() || null,
              rank: iIdx,
            })),
        })),
      };

      return fetchQuery(`/vendor/navigation/categories/${categoryId}`, {
        method: "POST",
        body,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendor-navigation"] });
      toast.success(t("storefrontNav.saved"));
    },
    onError: (err: Error) => {
      toast.error(err.message || t("storefrontNav.saveError"));
    },
  });

  const resetMutation = useMutation({
    mutationFn: (categoryId: string) =>
      fetchQuery(`/vendor/navigation/categories/${categoryId}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["vendor-navigation"] });
      toast.success(t("storefrontNav.resetSuccess"));
    },
    onError: (err: Error) => {
      toast.error(err.message || t("storefrontNav.resetError"));
    },
  });

  const addSection = () => {
    if (!draft) return;
    setDraft({
      ...draft,
      sections: [
        ...draft.sections,
        {
          key: nextKey("sec"),
          title: "Shop by type",
          source_type: MegaMenuSourceType.SUBCATEGORIES,
          attribute_handle: "",
          mode: MegaMenuMode.AUTO,
          max_items: "8",
          show_view_all: false,
          is_active: true,
          items: [],
        },
      ],
    });
  };

  const updateSection = (
    secKey: string,
    updater: (s: SectionDraft) => SectionDraft,
  ) => {
    if (!draft) return;
    setDraft({
      ...draft,
      sections: draft.sections.map((s) => (s.key === secKey ? updater(s) : s)),
    });
  };

  const removeSection = (secKey: string) => {
    if (!draft) return;
    setDraft({
      ...draft,
      sections: draft.sections.filter((s) => s.key !== secKey),
    });
  };

  const moveSection = (index: number, delta: -1 | 1) => {
    if (!draft) return;
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= draft.sections.length) return;
    const copy = [...draft.sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(nextIdx, 0, moved);
    setDraft({ ...draft, sections: copy });
  };

  return (
    <div className="flex flex-col gap-y-4">
      <Container className="divide-y p-0">
        <div className="px-6 py-4">
          <Heading level="h1">{t("storefrontNav.domain")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontNav.subtitle")}
          </Text>
        </div>

        <div className="px-6 py-4">
          {isPending ? (
            <Text size="small" className="text-ui-fg-subtle">
              {t("general.loading")}
            </Text>
          ) : categories.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle">
              {t("storefrontNav.noCategories")}
            </Text>
          ) : (
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const isSelected = cat.id === selectedCategoryId;
                return (
                  <Button
                    key={cat.id}
                    size="small"
                    variant={isSelected ? "primary" : "secondary"}
                    onClick={() => setSelectedCategoryId(cat.id)}
                  >
                    {cat.nav_label}
                    {!cat.show_in_nav && (
                      <Badge size="2xsmall" color="grey" className="ml-1">
                        {t("storefrontNav.hidden")}
                      </Badge>
                    )}
                  </Button>
                );
              })}
            </div>
          )}
        </div>
      </Container>

      {selectedCategory && draft && (
        <Container className="divide-y p-0">
          <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
            <div>
              <Heading level="h2">{selectedCategory.name}</Heading>
              <Text size="small" className="text-ui-fg-subtle">
                /{selectedCategory.handle}
              </Text>
            </div>
            <div className="flex items-center gap-2">
              {configByCategoryId.has(selectedCategory.id) && (
                <Button
                  size="small"
                  variant="secondary"
                  isLoading={resetMutation.isPending}
                  onClick={() => resetMutation.mutate(selectedCategory.id)}
                >
                  {t("storefrontNav.reset")}
                </Button>
              )}
              <Button
                size="small"
                isLoading={saveMutation.isPending}
                onClick={() =>
                  saveMutation.mutate({
                    categoryId: selectedCategory.id,
                    value: draft,
                  })
                }
              >
                {t("actions.save")}
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-4 px-6 py-4">
            <Heading level="h3">{t("storefrontNav.displaySettings")}</Heading>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("storefrontNav.fields.navLabel")}
                </Label>
                <Input
                  size="small"
                  value={draft.nav_label}
                  onChange={(e) =>
                    setDraft({ ...draft, nav_label: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("storefrontNav.fields.navRank")}
                </Label>
                <Input
                  size="small"
                  type="number"
                  min={0}
                  value={draft.nav_rank}
                  onChange={(e) =>
                    setDraft({ ...draft, nav_rank: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("storefrontNav.fields.accentTint")}
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    size="small"
                    placeholder="#FEF9C3"
                    value={draft.accent_tint}
                    onChange={(e) =>
                      setDraft({ ...draft, accent_tint: e.target.value })
                    }
                  />
                  {draft.accent_tint && (
                    <span
                      className="h-7 w-7 shrink-0 rounded border"
                      style={{ backgroundColor: draft.accent_tint }}
                    />
                  )}
                </div>
              </div>
              <div className="flex flex-col justify-end gap-2 pb-1">
                <div className="flex items-center gap-2">
                  <Switch
                    id="nav-show-in-nav"
                    checked={draft.show_in_nav}
                    onCheckedChange={(v) =>
                      setDraft({ ...draft, show_in_nav: v })
                    }
                  />
                  <Label htmlFor="nav-show-in-nav" size="small">
                    {t("storefrontNav.fields.showInNav")}
                  </Label>
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="nav-show-in-tiles"
                    checked={draft.show_in_home_tiles}
                    onCheckedChange={(v) =>
                      setDraft({ ...draft, show_in_home_tiles: v })
                    }
                  />
                  <Label htmlFor="nav-show-in-tiles" size="small">
                    {t("storefrontNav.fields.showInHomeTiles")}
                  </Label>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("storefrontNav.fields.tileImageUrl")}
                </Label>
                <Input
                  size="small"
                  placeholder="https://..."
                  value={draft.tile_image_url}
                  onChange={(e) =>
                    setDraft({ ...draft, tile_image_url: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("storefrontNav.fields.megaImageUrl")}
                </Label>
                <Input
                  size="small"
                  placeholder="https://..."
                  value={draft.mega_image_url}
                  onChange={(e) =>
                    setDraft({ ...draft, mega_image_url: e.target.value })
                  }
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label size="small" weight="plus">
                  {t("storefrontNav.fields.megaCtaUrl")}
                </Label>
                <Input
                  size="small"
                  placeholder="/c/beauty"
                  value={draft.mega_cta_url}
                  onChange={(e) =>
                    setDraft({ ...draft, mega_cta_url: e.target.value })
                  }
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col gap-4 px-6 py-4">
            <div className="flex items-center justify-between">
              <div>
                <Heading level="h3">{t("storefrontNav.columnsHeading")}</Heading>
                <Text size="small" className="text-ui-fg-subtle">
                  {t("storefrontNav.columnsHint")}
                </Text>
              </div>
              <Button size="small" variant="secondary" onClick={addSection}>
                {t("storefrontNav.addColumn")}
              </Button>
            </div>

            {draft.sections.length === 0 ? (
              <Text size="small" className="text-ui-fg-subtle">
                {t("storefrontNav.noColumns")}
              </Text>
            ) : (
              <div className="flex flex-col gap-4">
                {draft.sections.map((sec, secIdx) => {
                  const selectedAttr = attributes.find(
                    (a) =>
                      a.handle.toLowerCase() ===
                      sec.attribute_handle.toLowerCase(),
                  );
                  const showCuratedItems =
                    sec.mode === MegaMenuMode.CURATED ||
                    sec.source_type === MegaMenuSourceType.CUSTOM_LINKS;

                  return (
                    <div
                      key={sec.key}
                      className="border-ui-border-base bg-ui-bg-subtle flex flex-col gap-3 rounded-lg border p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Text size="small" weight="plus">
                          {t("storefrontNav.columnLabel", {
                            index: secIdx + 1,
                          })}
                        </Text>
                        <div className="flex items-center gap-2">
                          <Button
                            size="small"
                            variant="transparent"
                            disabled={secIdx === 0}
                            onClick={() => moveSection(secIdx, -1)}
                          >
                            ↑
                          </Button>
                          <Button
                            size="small"
                            variant="transparent"
                            disabled={secIdx === draft.sections.length - 1}
                            onClick={() => moveSection(secIdx, 1)}
                          >
                            ↓
                          </Button>
                          <Button
                            size="small"
                            variant="danger"
                            onClick={() => removeSection(sec.key)}
                          >
                            {t("actions.remove")}
                          </Button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
                        <div className="flex flex-col gap-1">
                          <Label size="xsmall" weight="plus">
                            {t("storefrontNav.fields.columnTitle")}
                          </Label>
                          <Input
                            size="small"
                            value={sec.title}
                            onChange={(e) =>
                              updateSection(sec.key, (s) => ({
                                ...s,
                                title: e.target.value,
                              }))
                            }
                          />
                        </div>

                        <div className="flex flex-col gap-1">
                          <Label size="xsmall" weight="plus">
                            {t("storefrontNav.fields.sourceType")}
                          </Label>
                          <Select
                            size="small"
                            value={sec.source_type}
                            onValueChange={(v) => {
                              const nextSource = v as MegaMenuSourceType;
                              updateSection(sec.key, (s) => ({
                                ...s,
                                source_type: nextSource,
                                mode:
                                  nextSource === MegaMenuSourceType.CUSTOM_LINKS
                                    ? MegaMenuMode.CURATED
                                    : s.mode,
                                items: [],
                              }));
                            }}
                          >
                            <Select.Trigger>
                              <Select.Value />
                            </Select.Trigger>
                            <Select.Content>
                              <Select.Item
                                value={MegaMenuSourceType.SUBCATEGORIES}
                              >
                                {t("storefrontNav.sources.subcategories")}
                              </Select.Item>
                              <Select.Item value={MegaMenuSourceType.BRANDS}>
                                {t("storefrontNav.sources.brands")}
                              </Select.Item>
                              <Select.Item
                                value={MegaMenuSourceType.ATTRIBUTE_VALUES}
                              >
                                {t("storefrontNav.sources.attributeValues")}
                              </Select.Item>
                              <Select.Item
                                value={MegaMenuSourceType.CUSTOM_LINKS}
                              >
                                {t("storefrontNav.sources.customLinks")}
                              </Select.Item>
                            </Select.Content>
                          </Select>
                        </div>

                        <div className="flex flex-col gap-1">
                          <Label size="xsmall" weight="plus">
                            {t("storefrontNav.fields.mode")}
                          </Label>
                          <Select
                            size="small"
                            value={sec.mode}
                            disabled={
                              sec.source_type ===
                              MegaMenuSourceType.CUSTOM_LINKS
                            }
                            onValueChange={(v) =>
                              updateSection(sec.key, (s) => ({
                                ...s,
                                mode: v as MegaMenuMode,
                              }))
                            }
                          >
                            <Select.Trigger>
                              <Select.Value />
                            </Select.Trigger>
                            <Select.Content>
                              <Select.Item value={MegaMenuMode.AUTO}>
                                {t("storefrontNav.modes.auto")}
                              </Select.Item>
                              <Select.Item value={MegaMenuMode.CURATED}>
                                {t("storefrontNav.modes.curated")}
                              </Select.Item>
                            </Select.Content>
                          </Select>
                        </div>

                        <div className="flex flex-col gap-1">
                          <Label size="xsmall" weight="plus">
                            {t("storefrontNav.fields.maxItems")}
                          </Label>
                          <Input
                            size="small"
                            type="number"
                            min={1}
                            max={50}
                            value={sec.max_items}
                            onChange={(e) =>
                              updateSection(sec.key, (s) => ({
                                ...s,
                                max_items: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-6">
                        {sec.source_type ===
                          MegaMenuSourceType.ATTRIBUTE_VALUES && (
                          <div className="flex min-w-[220px] flex-col gap-1">
                            <Label size="xsmall" weight="plus">
                              {t("storefrontNav.fields.attributeHandle")}
                            </Label>
                            <Select
                              size="small"
                              value={sec.attribute_handle}
                              onValueChange={(v) =>
                                updateSection(sec.key, (s) => ({
                                  ...s,
                                  attribute_handle: v,
                                }))
                              }
                            >
                              <Select.Trigger>
                                <Select.Value
                                  placeholder={t(
                                    "storefrontNav.selectAttribute",
                                  )}
                                />
                              </Select.Trigger>
                              <Select.Content>
                                {attributes.map((attr) => (
                                  <Select.Item
                                    key={attr.id}
                                    value={attr.handle}
                                  >
                                    {attr.name} ({attr.handle})
                                  </Select.Item>
                                ))}
                              </Select.Content>
                            </Select>
                          </div>
                        )}

                        <div className="flex items-center gap-2 pt-3">
                          <Switch
                            checked={sec.show_view_all}
                            onCheckedChange={(v) =>
                              updateSection(sec.key, (s) => ({
                                ...s,
                                show_view_all: v,
                              }))
                            }
                          />
                          <Label size="small">
                            {t("storefrontNav.fields.showViewAll")}
                          </Label>
                        </div>

                        <div className="flex items-center gap-2 pt-3">
                          <Switch
                            checked={sec.is_active}
                            onCheckedChange={(v) =>
                              updateSection(sec.key, (s) => ({
                                ...s,
                                is_active: v,
                              }))
                            }
                          />
                          <Label size="small">
                            {t("storefrontNav.fields.active")}
                          </Label>
                        </div>
                      </div>

                      {showCuratedItems && (
                        <div className="border-ui-border-base flex flex-col gap-2 border-t pt-3">
                          <div className="flex items-center justify-between">
                            <Text size="xsmall" weight="plus">
                              {t("storefrontNav.pinnedItems")}
                            </Text>
                            <Button
                              size="small"
                              variant="secondary"
                              onClick={() =>
                                updateSection(sec.key, (s) => ({
                                  ...s,
                                  items: [
                                    ...s.items,
                                    {
                                      key: nextKey("item"),
                                      target_type: defaultTargetTypeForSource(
                                        s.source_type,
                                      ),
                                      target_id: "",
                                      label_override: "",
                                      href_override: "",
                                    },
                                  ],
                                }))
                              }
                            >
                              {t("storefrontNav.addItem")}
                            </Button>
                          </div>

                          {sec.items.map((item) => (
                            <div
                              key={item.key}
                              className="grid grid-cols-1 items-center gap-2 md:grid-cols-4"
                            >
                              {item.target_type ===
                                MegaMenuTargetType.CATEGORY && (
                                <Select
                                  size="small"
                                  value={item.target_id}
                                  onValueChange={(v) =>
                                    updateSection(sec.key, (s) => ({
                                      ...s,
                                      items: s.items.map((it) =>
                                        it.key === item.key
                                          ? { ...it, target_id: v }
                                          : it,
                                      ),
                                    }))
                                  }
                                >
                                  <Select.Trigger>
                                    <Select.Value
                                      placeholder={t(
                                        "storefrontNav.selectCategory",
                                      )}
                                    />
                                  </Select.Trigger>
                                  <Select.Content>
                                    {selectedCategory.subcategories.map(
                                      (sub) => (
                                        <Select.Item
                                          key={sub.id}
                                          value={sub.id}
                                        >
                                          {sub.name}
                                        </Select.Item>
                                      ),
                                    )}
                                  </Select.Content>
                                </Select>
                              )}

                              {item.target_type ===
                                MegaMenuTargetType.BRAND && (
                                <Select
                                  size="small"
                                  value={item.target_id}
                                  onValueChange={(v) =>
                                    updateSection(sec.key, (s) => ({
                                      ...s,
                                      items: s.items.map((it) =>
                                        it.key === item.key
                                          ? { ...it, target_id: v }
                                          : it,
                                      ),
                                    }))
                                  }
                                >
                                  <Select.Trigger>
                                    <Select.Value
                                      placeholder={t(
                                        "storefrontNav.selectBrand",
                                      )}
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
                              )}

                              {item.target_type ===
                                MegaMenuTargetType.ATTRIBUTE_VALUE && (
                                <Select
                                  size="small"
                                  value={item.target_id}
                                  onValueChange={(v) =>
                                    updateSection(sec.key, (s) => ({
                                      ...s,
                                      items: s.items.map((it) =>
                                        it.key === item.key
                                          ? { ...it, target_id: v }
                                          : it,
                                      ),
                                    }))
                                  }
                                >
                                  <Select.Trigger>
                                    <Select.Value
                                      placeholder={t(
                                        "storefrontNav.selectValue",
                                      )}
                                    />
                                  </Select.Trigger>
                                  <Select.Content>
                                    {(selectedAttr?.possible_values ?? []).map(
                                      (pv) => (
                                        <Select.Item key={pv.id} value={pv.id}>
                                          {pv.value}
                                        </Select.Item>
                                      ),
                                    )}
                                  </Select.Content>
                                </Select>
                              )}

                              {item.target_type === MegaMenuTargetType.URL && (
                                <Input
                                  size="small"
                                  placeholder="/c/beauty?badge=bestseller"
                                  value={item.href_override}
                                  onChange={(e) =>
                                    updateSection(sec.key, (s) => ({
                                      ...s,
                                      items: s.items.map((it) =>
                                        it.key === item.key
                                          ? {
                                              ...it,
                                              href_override: e.target.value,
                                            }
                                          : it,
                                      ),
                                    }))
                                  }
                                />
                              )}

                              <Input
                                size="small"
                                placeholder={t(
                                  "storefrontNav.fields.labelOverride",
                                )}
                                value={item.label_override}
                                onChange={(e) =>
                                  updateSection(sec.key, (s) => ({
                                    ...s,
                                    items: s.items.map((it) =>
                                      it.key === item.key
                                        ? {
                                            ...it,
                                            label_override: e.target.value,
                                          }
                                        : it,
                                    ),
                                  }))
                                }
                              />

                              {item.target_type !== MegaMenuTargetType.URL && (
                                <Input
                                  size="small"
                                  placeholder={t(
                                    "storefrontNav.fields.hrefOverride",
                                  )}
                                  value={item.href_override}
                                  onChange={(e) =>
                                    updateSection(sec.key, (s) => ({
                                      ...s,
                                      items: s.items.map((it) =>
                                        it.key === item.key
                                          ? {
                                              ...it,
                                              href_override: e.target.value,
                                            }
                                          : it,
                                      ),
                                    }))
                                  }
                                />
                              )}

                              <div className="flex justify-end">
                                <Button
                                  size="small"
                                  variant="transparent"
                                  onClick={() =>
                                    updateSection(sec.key, (s) => ({
                                      ...s,
                                      items: s.items.filter(
                                        (it) => it.key !== item.key,
                                      ),
                                    }))
                                  }
                                >
                                  {t("actions.remove")}
                                </Button>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Container>
      )}
    </div>
  );
};
