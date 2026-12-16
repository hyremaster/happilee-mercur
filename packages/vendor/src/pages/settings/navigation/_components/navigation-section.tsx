import {
  BrandDTO,
  CategoryMerchandisingDTO,
  StoreNavigationResponse,
} from "@mercurjs/types";
import { Button, Container, Heading, Prompt, Select, Text, toast, usePrompt } from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { FullPreview, PreviewActions, PreviewPanel, usePreviewPanel } from "@components/storefront-preview";
import { fetchQuery } from "@lib/client";

import { CategoryEditor } from "./category-editor";
import { CategoryList, type CategoryRow } from "./category-list";
import {
  previewItems,
  sameDraft,
  toDraft,
  toSaveBody,
  type AttributeRef,
  type CategoryDraft,
} from "./nav-draft";
import { NavFullPreview } from "./nav-full-preview";
import { NavPreview, type PreviewColumn } from "./nav-preview";

type VendorNavigationResponse = {
  configs: CategoryMerchandisingDTO[];
  navigation: StoreNavigationResponse;
  empty_category_ids?: string[];
};

type ListPatch = { show_in_nav?: boolean; show_in_home_tiles?: boolean; nav_rank?: number };

const NAV_KEY = ["vendor-navigation"];

/**
 * Settings › Navigation & Mega Menu. Left: every top-level category in top bar
 * order (dragging and switches save straight away). Middle: the chosen
 * category's label, tile and mega menu (saved with the bar at the bottom).
 * Right: a live preview of the result.
 */
export const NavigationSection = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const prompt = usePrompt();

  const { data: navData, isPending } = useQuery<VendorNavigationResponse>({
    queryKey: NAV_KEY,
    queryFn: () => fetchQuery("/vendor/navigation", { method: "GET" }),
  });
  const { data: brandsData } = useQuery<{ brands: BrandDTO[] }>({
    queryKey: ["vendor-brands", "nav-picker"],
    queryFn: () => fetchQuery("/vendor/brands", { method: "GET", query: { limit: 200 } }),
  });
  const { data: attrsData } = useQuery<{ attributes: AttributeRef[] }>({
    queryKey: ["vendor-attributes", "nav-picker"],
    queryFn: () => fetchQuery("/vendor/attributes", { method: "GET", query: { limit: 100 } }),
  });

  const categories = useMemo(() => navData?.navigation?.categories ?? [], [navData?.navigation?.categories]);
  const configById = useMemo(() => new Map((navData?.configs ?? []).map((c) => [c.product_category_id, c])), [navData?.configs]);
  const emptyIds = useMemo(() => new Set(navData?.empty_category_ids ?? []), [navData?.empty_category_ids]);
  const brands = useMemo(() => (brandsData?.brands ?? []).filter((b) => b.is_active), [brandsData?.brands]);
  const attributes = attrsData?.attributes ?? [];

  // List state, changed optimistically and saved straight away.
  const [order, setOrder] = useState<string[]>([]);
  const [flags, setFlags] = useState<Record<string, { inNav: boolean; inTiles: boolean }>>({});
  useEffect(() => {
    setOrder(categories.map((c) => c.id));
    setFlags(Object.fromEntries(categories.map((c) => [c.id, { inNav: c.show_in_nav, inTiles: c.show_in_home_tiles }])));
  }, [categories]);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = usePreviewPanel("navigation");
  const [fullOpen, setFullOpen] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<CategoryDraft | null>(null);
  const [baseline, setBaseline] = useState<CategoryDraft | null>(null);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);

  const selected = categories.find((c) => c.id === selectedId) ?? null;
  const dirty = Boolean(draft && baseline && !sameDraft(draft, baseline));

  useEffect(() => {
    if (!selectedId && categories.length > 0) setSelectedId(categories[0].id);
  }, [categories, selectedId]);

  // Load the draft when another category opens, and refresh it after a save
  // or refetch only while it has no unsaved edits.
  useEffect(() => {
    if (!selected) {
      setDraft(null);
      setBaseline(null);
      setLoadedFor(null);
      return;
    }
    const fresh = toDraft(configById.get(selected.id), selected);
    if (loadedFor !== selected.id || !dirty) {
      setDraft(fresh);
      setBaseline(fresh);
      setLoadedFor(selected.id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected, configById]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const post = (categoryId: string, body: object) =>
    fetchQuery(`/vendor/navigation/categories/${categoryId}`, { method: "POST", body });

  const listMutation = useMutation({
    mutationFn: (changes: { id: string; patch: ListPatch }[]) => Promise.all(changes.map((c) => post(c.id, c.patch))),
    onSettled: () => queryClient.invalidateQueries({ queryKey: NAV_KEY }),
  });

  const saveMutation = useMutation({
    mutationFn: ({ id, value }: { id: string; value: CategoryDraft }) => post(id, toSaveBody(value)),
    onError: (err: Error) => toast.error(err.message || t("storefrontNav.saveError")),
  });

  const resetMutation = useMutation({
    mutationFn: (id: string) => fetchQuery(`/vendor/navigation/categories/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: NAV_KEY });
      toast.success(t("storefrontNav.resetSuccess"));
    },
    onError: (err: Error) => toast.error(err.message || t("storefrontNav.resetError")),
  });

  const labelOf = (id: string) => {
    if (id === selectedId && draft) return draft.nav_label.trim() || selected?.name || "";
    return categories.find((c) => c.id === id)?.nav_label ?? "";
  };

  const toggle = (id: string, key: "inNav" | "inTiles", value: boolean) => {
    const before = flags[id];
    setFlags({ ...flags, [id]: { ...before, [key]: value } });
    const label = labelOf(id);
    listMutation.mutate([{ id, patch: key === "inNav" ? { show_in_nav: value } : { show_in_home_tiles: value } }], {
      onSuccess: () =>
        toast.success(
          t(key === "inNav" ? (value ? "storefrontNav.toasts.navShown" : "storefrontNav.toasts.navHidden") : value ? "storefrontNav.toasts.tileShown" : "storefrontNav.toasts.tileHidden", { label })
        ),
      onError: (err: Error) => {
        setFlags((f) => ({ ...f, [id]: before }));
        toast.error(err.message || t("storefrontNav.saveError"));
      },
    });
  };

  const reorder = (ids: string[]) => {
    const before = order;
    setOrder(ids);
    const rank = new Map(categories.map((c) => [c.id, c.nav_rank]));
    const changes = ids.flatMap((id, index) => (rank.get(id) === index ? [] : [{ id, patch: { nav_rank: index } }]));
    if (changes.length === 0) return;
    listMutation.mutate(changes, {
      onSuccess: () => toast.success(t("storefrontNav.toasts.orderSaved")),
      onError: (err: Error) => {
        setOrder(before);
        toast.error(err.message || t("storefrontNav.saveError"));
      },
    });
  };

  const save = async () => {
    if (!selectedId || !draft) return false;
    try {
      await saveMutation.mutateAsync({ id: selectedId, value: draft });
    } catch {
      return false;
    }
    setBaseline(draft);
    toast.success(t("storefrontNav.toasts.saved", { label: labelOf(selectedId) }));
    await queryClient.invalidateQueries({ queryKey: NAV_KEY });
    return true;
  };

  const discard = () => baseline && setDraft(baseline);

  const open = (id: string) => {
    if (id === selectedId) return;
    if (dirty) {
      setPendingId(id);
      return;
    }
    setSelectedId(id);
  };

  const reset = async () => {
    if (!selected) return;
    const ok = await prompt({
      title: t("storefrontNav.resetConfirm.title", { label: labelOf(selected.id) }),
      description: t("storefrontNav.resetConfirm.body"),
      confirmText: t("storefrontNav.resetConfirm.confirm"),
      cancelText: t("actions.cancel"),
      variant: "danger",
    });
    if (!ok) return;
    const fresh = toDraft(undefined, { ...selected, nav_label: selected.name });
    setDraft(fresh);
    setBaseline(fresh);
    resetMutation.mutate(selected.id);
  };

  const rows: CategoryRow[] = order.flatMap((id) => {
    const c = categories.find((x) => x.id === id);
    if (!c) return [];
    return [{
      id,
      name: c.name,
      label: labelOf(id),
      inNav: flags[id]?.inNav ?? c.show_in_nav,
      inTiles: flags[id]?.inTiles ?? c.show_in_home_tiles,
      empty: emptyIds.has(id),
      dirty: id === selectedId && dirty,
    }];
  });

  const navOrder = rows.filter((r) => r.inNav);
  const selectedRow = rows.find((r) => r.id === selectedId);
  const position = selectedRow?.inNav
    ? t("storefrontNav.topBar.positionValue", { index: navOrder.findIndex((r) => r.id === selectedId) + 1, total: navOrder.length })
    : t("storefrontNav.topBar.positionHidden");

  // A category's menu columns: the open draft for the chosen category, the
  // saved settings for the others. With no columns the storefront lists the
  // sub-categories under "Shop by type".
  const columnsFor = (id: string): PreviewColumn[] => {
    const cat = categories.find((c) => c.id === id);
    if (!cat) return [];
    const d = id === selectedId && draft ? draft : toDraft(configById.get(id), cat);
    const refs = { subcategories: cat.subcategories, brands, attributes };
    if (d.sections.length === 0) {
      return cat.subcategories.length > 0 ? [{ key: "fallback", title: "Shop by type", items: cat.subcategories.map((sc) => sc.name), viewAll: true }] : [];
    }
    return d.sections
      .filter((sec) => sec.is_active)
      .map((sec) => ({ key: sec.key, title: sec.title || t("storefrontNav.columns.untitled"), items: previewItems(sec, refs), viewAll: sec.show_view_all }))
      .filter((c) => c.items.length > 0);
  };
  const promoFor = (id: string) => (id === selectedId && draft ? draft.mega_image_url : categories.find((c) => c.id === id)?.mega_image_url ?? "");
  const tiles = rows
    .filter((r) => r.inTiles)
    .map((r) => {
      const c = categories.find((x) => x.id === r.id);
      const isSel = r.id === selectedId;
      return {
        id: r.id,
        label: r.label,
        accent: (isSel ? draft?.accent_tint : c?.accent_tint) || "",
        imageUrl: (isSel ? draft?.tile_image_url : c?.tile_image_url) || "",
        selected: isSel,
      };
    });
  const fullMenuFor = menuFor ?? selectedId ?? "";
  const fullRow = rows.find((r) => r.id === fullMenuFor);

  return (
    <div className="flex flex-col gap-y-4 pb-24">
      <Container className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
        <div>
          <Heading level="h1">{t("storefrontNav.domain")}</Heading>
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontNav.subtitle")}
          </Text>
        </div>
        <PreviewActions
          panelOpen={panelOpen}
          onTogglePanel={() => setPanelOpen(!panelOpen)}
          onOpenFull={() => {
            setMenuFor(selectedId);
            setFullOpen(true);
          }}
          disabled={!selected}
        />
      </Container>

      {isPending ? (
        <Container className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontNav.loading")}
          </Text>
        </Container>
      ) : (
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-[1_1_250px] lg:max-w-[300px]">
            <CategoryList
              rows={rows}
              selectedId={selectedId}
              onSelect={open}
              onReorder={reorder}
              onToggleNav={(id, v) => toggle(id, "inNav", v)}
              onToggleTiles={(id, v) => toggle(id, "inTiles", v)}
              onCreated={(id) => open(id)}
            />
          </div>

          <div className="min-w-0 flex-[3_1_320px]">
            {selected && draft && selectedRow ? (
              <CategoryEditor
                category={selected}
                draft={draft}
                onChange={setDraft}
                inNav={selectedRow.inNav}
                inTiles={selectedRow.inTiles}
                onToggleNav={(v) => toggle(selected.id, "inNav", v)}
                onToggleTiles={(v) => toggle(selected.id, "inTiles", v)}
                position={position}
                empty={selectedRow.empty}
                canReset={configById.has(selected.id)}
                onReset={reset}
                brands={brands}
                attributes={attributes}
              />
            ) : (
              <Container className="px-6 py-4">
                <Text size="small" className="text-ui-fg-subtle">
                  {t("storefrontNav.noCategories")}
                </Text>
              </Container>
            )}
          </div>

          {panelOpen && selected && draft && selectedRow && (
            <div className="min-w-0 flex-[0_1_360px] lg:sticky lg:top-4">
              <PreviewPanel
                onExpand={() => {
                  setMenuFor(selectedId);
                  setFullOpen(true);
                }}
                onClose={() => setPanelOpen(false)}
                note={t("storefrontNav.preview.note")}
              >
                <NavPreview
                  label={labelOf(selected.id)}
                  inNav={selectedRow.inNav}
                  navItems={navOrder.map((r) => ({ id: r.id, label: r.label, selected: r.id === selectedId }))}
                  columns={columnsFor(selected.id)}
                  promoImageUrl={draft.mega_image_url}
                  tiles={tiles}
                />
              </PreviewPanel>
            </div>
          )}
        </div>
      )}

      <FullPreview
        open={fullOpen}
        onOpenChange={setFullOpen}
        title={t("storefrontPreview.navTitle")}
        unsaved={dirty}
        controls={
          <div className="flex items-center gap-2">
            <Text size="small" className="text-ui-fg-subtle" id="nav-full-menu-for">
              {t("storefrontPreview.menuFor")}
            </Text>
            <div className="w-44">
              <Select value={fullMenuFor} onValueChange={setMenuFor}>
                <Select.Trigger aria-labelledby="nav-full-menu-for" data-testid="nav-full-menu-for">
                  <Select.Value />
                </Select.Trigger>
                <Select.Content>
                  {navOrder.map((r) => (
                    <Select.Item key={r.id} value={r.id}>
                      {r.label}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
          </div>
        }
      >
        {(device) => (
          <NavFullPreview
            device={device}
            navItems={navOrder.map((r) => ({ id: r.id, label: r.label }))}
            menuFor={fullMenuFor}
            label={labelOf(fullMenuFor)}
            inNav={Boolean(fullRow?.inNav)}
            columns={columnsFor(fullMenuFor)}
            promoImageUrl={promoFor(fullMenuFor)}
            tiles={tiles}
          />
        )}
      </FullPreview>

      {dirty && (
        <section
          aria-label={t("storefrontNav.saveBar.label")}
          className="bg-ui-contrast-bg-base text-ui-contrast-fg-primary fixed bottom-5 left-1/2 z-20 flex max-w-[calc(100%-32px)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl py-2 pl-4 pr-2 shadow-elevation-modal"
          data-testid="nav-save-bar"
        >
          <Text size="small">{t("storefrontNav.saveBar.text", { label: labelOf(selectedId ?? "") })}</Text>
          <Button size="small" variant="secondary" onClick={discard} disabled={saveMutation.isPending}>
            {t("storefrontNav.saveBar.discard")}
          </Button>
          <Button size="small" onClick={() => void save()} isLoading={saveMutation.isPending}>
            {t("actions.save")}
          </Button>
        </section>
      )}

      <Prompt open={pendingId !== null} variant="confirmation">
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>{t("storefrontNav.switchConfirm.title", { label: labelOf(selectedId ?? "") })}</Prompt.Title>
            <Prompt.Description>{t("storefrontNav.switchConfirm.body")}</Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel onClick={() => setPendingId(null)}>{t("storefrontNav.switchConfirm.keep")}</Prompt.Cancel>
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                discard();
                setSelectedId(pendingId);
                setPendingId(null);
              }}
            >
              {t("storefrontNav.saveBar.discard")}
            </Button>
            <Prompt.Action
              onClick={async () => {
                const target = pendingId;
                if (await save()) setSelectedId(target);
                setPendingId(null);
              }}
            >
              {t("storefrontNav.switchConfirm.save")}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>
    </div>
  );
};
