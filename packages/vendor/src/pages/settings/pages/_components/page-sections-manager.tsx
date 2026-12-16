import { BrandDTO, StoreNavigationResponse, StorefrontSectionDTO, StorefrontSectionType } from "@mercurjs/types";
import { Button, Container, Heading, Prompt, Tabs, Text, toast, usePrompt } from "@medusajs/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { FullPreview, PreviewActions, PreviewPanel, StorefrontFrame, usePreviewPanel } from "@components/storefront-preview";
import { fetchQuery } from "@lib/client";

import { PagePreview, PageSectionsView, type HomeTile } from "./page-preview";
import { usePickedProducts } from "./product-picker";
import {
  isBlocking,
  moveAfter,
  newDraft,
  pageName,
  sameDraft,
  sectionProblem,
  sectionStatus,
  toBody,
  toDraft,
  type AttributeRef,
  type PickerRefs,
  type SectionDraft,
} from "./section-draft";
import { SectionEditor } from "./section-editor";
import { SectionGallery } from "./section-gallery";
import { SectionList, type RowStatus, type SectionRow } from "./section-list";

type PagesResponse = { pages: { slug: string; section_count: number }[] };
type SectionsResponse = { page_slug: string; sections: StorefrontSectionDTO[] };
type CategoryRow = { id: string; name: string; handle: string; parent_category_id?: string | null };

type Pending = { kind: "section"; key: string } | { kind: "page"; slug: string };

const PAGES_KEY = ["vendor-pages"];
const sectionsKey = (slug: string) => ["vendor-page-sections", slug];
const base = (slug: string) => `/vendor/pages/${encodeURIComponent(slug)}/sections`;

let newCounter = 0;

/**
 * Settings › Home & Page Sections. Tabs pick the page; left, its sections in
 * page order (dragging and the switch save straight away); middle, the chosen
 * section (saved with the bar at the bottom); right, the page as shoppers see it.
 */
export const PageSectionsManager = () => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const prompt = usePrompt();

  const [page, setPage] = useState("home");

  const { data: pagesData } = useQuery<PagesResponse>({
    queryKey: PAGES_KEY,
    queryFn: () => fetchQuery("/vendor/pages", { method: "GET" }),
  });
  const { data, isPending } = useQuery<SectionsResponse>({
    queryKey: sectionsKey(page),
    queryFn: () => fetchQuery(base(page), { method: "GET" }),
  });
  const { data: catData } = useQuery<{ product_categories: CategoryRow[] }>({
    queryKey: ["vendor-categories-picker"],
    queryFn: () => fetchQuery("/vendor/product-categories", { method: "GET", query: { limit: 500 } }),
  });
  const { data: brandsData } = useQuery<{ brands: BrandDTO[] }>({
    queryKey: ["vendor-brands", "page-picker"],
    queryFn: () => fetchQuery("/vendor/brands", { method: "GET", query: { limit: 200 } }),
  });
  const { data: tagsData } = useQuery<{ product_tags: { id: string; value: string }[] }>({
    queryKey: ["vendor-tags-picker"],
    queryFn: () => fetchQuery("/vendor/product-tags", { method: "GET", query: { limit: 200 } }),
  });
  const { data: attrsData } = useQuery<{ attributes: AttributeRef[] }>({
    queryKey: ["vendor-attributes", "page-picker"],
    queryFn: () => fetchQuery("/vendor/attributes", { method: "GET", query: { limit: 100 } }),
  });
  const { data: navData } = useQuery<{ navigation: StoreNavigationResponse }>({
    queryKey: ["vendor-navigation"],
    queryFn: () => fetchQuery("/vendor/navigation", { method: "GET" }),
  });

  const refs: PickerRefs = useMemo(() => {
    const cats = catData?.product_categories ?? [];
    const handleById = new Map(cats.map((c) => [c.id, c.handle]));
    return {
      categories: cats.map((c) => ({ id: c.id, name: c.name, handle: c.handle, parent_handle: c.parent_category_id ? handleById.get(c.parent_category_id) ?? null : null })),
      brands: (brandsData?.brands ?? []).filter((b) => b.is_active).map((b) => ({ id: b.id, name: b.name, handle: b.handle, is_featured: Boolean(b.is_featured) })),
      tags: tagsData?.product_tags ?? [],
      attributes: attrsData?.attributes ?? [],
    };
  }, [catData, brandsData, tagsData, attrsData]);

  const homeTiles: HomeTile[] = useMemo(
    () =>
      (navData?.navigation?.categories ?? []).map((c) => ({
        id: c.id,
        label: c.nav_label || c.name,
        imageUrl: c.tile_image_url ?? "",
        accent: c.accent_tint ?? "",
        inTiles: c.show_in_home_tiles,
      })),
    [navData]
  );

  const topBar = useMemo(
    () => (navData?.navigation?.categories ?? []).filter((c) => c.show_in_nav).map((c) => ({ id: c.id, label: c.nav_label || c.name, selected: false })),
    [navData]
  );

  const sections = useMemo(() => data?.sections ?? [], [data?.sections]);
  const byId = useMemo(() => new Map(sections.map((s) => [s.id, s])), [sections]);

  // List state, changed optimistically and saved straight away.
  const [order, setOrder] = useState<string[]>([]);
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  useEffect(() => {
    setOrder(sections.map((s) => s.id));
    setVisible(Object.fromEntries(sections.map((s) => [s.id, s.is_active])));
  }, [sections]);

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [draft, setDraft] = useState<SectionDraft | null>(null);
  const [baseline, setBaseline] = useState<SectionDraft | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [panelOpen, setPanelOpen] = usePreviewPanel("pages");
  const [fullOpen, setFullOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);

  const dirty = Boolean(draft && (draft.id === null || (baseline && !sameDraft(draft, baseline))));
  const now = new Date();

  // Open the first section when a page loads.
  useEffect(() => {
    if (isPending) return;
    if (selectedKey && (byId.has(selectedKey) || draft?.key === selectedKey)) return;
    setSelectedKey(sections[0]?.id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isPending, sections]);

  // Load the draft when another section opens; refresh it after a save or
  // refetch only while it has no unsaved edits.
  useEffect(() => {
    if (!selectedKey) {
      setDraft(null);
      setBaseline(null);
      return;
    }
    const dto = byId.get(selectedKey);
    if (!dto) return;
    const fresh = toDraft(dto, refs);
    if (draft?.key !== selectedKey || !dirty) {
      setDraft(fresh);
      setBaseline(fresh);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedKey, byId, refs]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const refresh = () =>
    Promise.all([queryClient.invalidateQueries({ queryKey: sectionsKey(page) }), queryClient.invalidateQueries({ queryKey: PAGES_KEY })]);

  const titleOf = (d: SectionDraft) => d.title.trim() || d.cta_label.trim() || t("storefrontPages.editor.untitled", { type: t(`storefrontPages.types.${d.type}`).toLowerCase() });
  const draftFor = (id: string): SectionDraft | null => {
    if (draft?.key === id) return draft;
    const dto = byId.get(id);
    return dto ? toDraft(dto, refs) : null;
  };
  const statusOf = (d: SectionDraft): RowStatus => (d.id === null ? { kind: "new" } : sectionStatus({ ...d, is_active: visible[d.key] ?? d.is_active }, now));

  const saveMutation = useMutation({
    mutationFn: (d: SectionDraft) =>
      d.id
        ? fetchQuery(`${base(page)}/${d.id}`, { method: "POST", body: toBody(d, refs) })
        : fetchQuery(base(page), { method: "POST", body: { ...toBody(d, refs), rank: order.length } }),
    onError: (err: Error) => toast.error(err.message || t("storefrontPages.toasts.saveError")),
  });

  const listMutation = useMutation({
    mutationFn: (run: () => Promise<unknown>) => run(),
    onSettled: () => refresh(),
  });

  const save = async (): Promise<boolean> => {
    if (!draft) return false;
    if (isBlocking(sectionProblem(draft, new Date()))) {
      toast.error(t("storefrontPages.problems.fixFirst"));
      return false;
    }
    let res: { section: StorefrontSectionDTO };
    try {
      res = await saveMutation.mutateAsync(draft);
    } catch {
      return false;
    }
    const fresh = toDraft(res.section, refs);
    if (!draft.id) setOrder((o) => [...o, fresh.key]);
    setDraft(fresh);
    setBaseline(fresh);
    setSelectedKey(fresh.key);
    toast.success(t(draft.id ? "storefrontPages.toasts.saved" : "storefrontPages.toasts.created", { title: titleOf(fresh) }));
    await refresh();
    return true;
  };

  const discard = () => {
    if (!draft) return;
    if (draft.id === null) {
      setDraft(null);
      setBaseline(null);
      setSelectedKey(order[0] ?? null);
      return;
    }
    if (baseline) setDraft(baseline);
  };

  const go = (target: Pending) => {
    if (target.kind === "page") {
      setPage(target.slug);
      setSelectedKey(null);
      setDraft(null);
      setBaseline(null);
    } else {
      setSelectedKey(target.key);
    }
  };

  const request = (target: Pending) => {
    if (target.kind === "section" && target.key === selectedKey) return;
    if (target.kind === "page" && target.slug === page) return;
    if (dirty) {
      setPending(target);
      return;
    }
    go(target);
  };

  const add = (type: StorefrontSectionType) => {
    setGalleryOpen(false);
    if (dirty) {
      toast.error(t("storefrontPages.list.saveFirst"));
      return;
    }
    newCounter += 1;
    const fresh = newDraft(type, `new:${newCounter}`);
    setDraft(fresh);
    setBaseline(fresh);
    setSelectedKey(fresh.key);
  };

  const toggle = (id: string, value: boolean) => {
    const before = visible[id];
    setVisible({ ...visible, [id]: value });
    if (draft?.key === id) {
      setDraft({ ...draft, is_active: value });
      if (baseline) setBaseline({ ...baseline, is_active: value });
    }
    const d = draftFor(id);
    const title = d ? titleOf(d) : "";
    listMutation.mutate(() => fetchQuery(`${base(page)}/${id}`, { method: "POST", body: { is_active: value } }), {
      onSuccess: () => toast.success(t(value ? "storefrontPages.toasts.shown" : "storefrontPages.toasts.hidden", { title })),
      onError: (err: Error) => {
        setVisible((v) => ({ ...v, [id]: before }));
        toast.error(err.message || t("storefrontPages.toasts.saveError"));
      },
    });
  };

  const reorder = (keys: string[]) => {
    const ids = keys.filter((k) => byId.has(k));
    const before = order;
    if (ids.join() === before.join()) return;
    setOrder(ids);
    listMutation.mutate(() => fetchQuery(`${base(page)}/reorder`, { method: "POST", body: { section_ids: ids } }), {
      onSuccess: () => toast.success(t("storefrontPages.toasts.orderSaved")),
      onError: (err: Error) => {
        setOrder(before);
        toast.error(err.message || t("storefrontPages.toasts.saveError"));
      },
    });
  };

  const duplicate = async () => {
    const source = baseline ?? draft;
    if (!source?.id) return;
    const copy = { ...source, id: null, title: t("storefrontPages.toasts.copySuffix", { title: titleOf(source) }), is_active: false };
    try {
      const res: { section: StorefrontSectionDTO } = await fetchQuery(base(page), { method: "POST", body: toBody(copy, refs) });
      const ids = moveAfter([...order, res.section.id], res.section.id, source.id);
      await fetchQuery(`${base(page)}/reorder`, { method: "POST", body: { section_ids: ids } });
      setOrder(ids);
      toast.success(t("storefrontPages.toasts.duplicated"));
      if (!dirty) setSelectedKey(res.section.id);
    } catch (err) {
      toast.error((err as Error).message || t("storefrontPages.toasts.saveError"));
    }
    await refresh();
  };

  const remove = async () => {
    if (!draft) return;
    if (draft.id === null) {
      discard();
      return;
    }
    const ok = await prompt({
      title: t("storefrontPages.deleteConfirm.title", { title: titleOf(draft) }),
      description: t("storefrontPages.deleteConfirm.body", { page: pageName(page) }),
      confirmText: t("storefrontPages.deleteConfirm.confirm"),
      cancelText: t("actions.cancel"),
      variant: "danger",
    });
    if (!ok) return;
    const id = draft.id;
    try {
      await fetchQuery(`${base(page)}/${id}`, { method: "DELETE" });
    } catch (err) {
      toast.error((err as Error).message || t("storefrontPages.toasts.deleteError"));
      return;
    }
    const next = order.filter((x) => x !== id);
    setOrder(next);
    setDraft(null);
    setBaseline(null);
    setSelectedKey(next[Math.max(0, order.indexOf(id) - 1)] ?? null);
    toast.success(t("storefrontPages.toasts.deleted"));
    await refresh();
  };

  // Rows: saved sections in order, then a new one that isn't saved yet.
  const rowDrafts = order.flatMap((id) => {
    const d = draftFor(id);
    return d ? [d] : [];
  });
  if (draft && draft.id === null) rowDrafts.push(draft);
  const rows: SectionRow[] = rowDrafts.map((d) => ({
    id: d.key,
    saved: d.id !== null,
    type: d.type,
    title: titleOf(d),
    status: statusOf(d),
    visible: visible[d.key] ?? d.is_active,
    dirty: d.key === draft?.key && dirty,
  }));

  const pageTabs = useMemo(() => {
    const list = pagesData?.pages ?? [{ slug: "home", section_count: 0 }];
    return list.some((p) => p.slug === page) ? list : [...list, { slug: page, section_count: 0 }];
  }, [pagesData, page]);

  const manualIds = [...new Set(rowDrafts.flatMap((d) => (d.type === StorefrontSectionType.PRODUCT_RAIL ? d.product_ids : [])))];
  const { data: productsData } = usePickedProducts(manualIds);
  const products = new Map((productsData?.products ?? []).map((p) => [p.id, p]));

  const pageLabel = pageName(page);
  const problem = draft ? sectionProblem(draft, now) : null;

  return (
    <div className="flex flex-col gap-y-4 pb-24">
      <Container className="flex flex-col gap-3 px-6 pb-0 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Heading level="h1">{t("storefrontPages.domain")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">
              {t("storefrontPages.subtitle")}
            </Text>
          </div>
          <PreviewActions panelOpen={panelOpen} onTogglePanel={() => setPanelOpen(!panelOpen)} onOpenFull={() => setFullOpen(true)} disabled={isPending} />
        </div>
        <Tabs value={page} onValueChange={(slug) => request({ kind: "page", slug })}>
          <Tabs.List aria-label={t("storefrontPages.pages.label")} className="flex-wrap pb-3">
            {pageTabs.map((p) => (
              <Tabs.Trigger key={p.slug} value={p.slug} data-testid={`page-tab-${p.slug}`}>
                {pageName(p.slug)}
                <span className="text-ui-fg-muted ml-1">{p.section_count}</span>
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        </Tabs>
      </Container>

      {isPending ? (
        <Container className="px-6 py-4">
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontPages.loading")}
          </Text>
        </Container>
      ) : (
        <div className="flex flex-wrap items-start gap-4">
          <div className="min-w-0 flex-[1_1_250px] lg:max-w-[320px]">
            <SectionList
              pageLabel={pageLabel}
              rows={rows}
              selectedId={selectedKey}
              onSelect={(key) => request({ kind: "section", key })}
              onReorder={reorder}
              onToggle={toggle}
              onAdd={() => setGalleryOpen(true)}
            />
          </div>

          <div className="min-w-0 flex-[3_1_320px]">
            {draft ? (
              <SectionEditor
                key={draft.key}
                draft={draft}
                onChange={setDraft}
                title={titleOf(draft)}
                status={statusOf(draft)}
                problem={problem}
                refs={refs}
                onDuplicate={() => void duplicate()}
                onDelete={() => void remove()}
                busy={saveMutation.isPending}
              />
            ) : (
              <Container className="px-6 py-4">
                <Text size="small" className="text-ui-fg-subtle">
                  {t("storefrontPages.editor.none")}
                </Text>
              </Container>
            )}
          </div>

          {panelOpen && (
            <div className="min-w-0 flex-[0_1_360px] lg:sticky lg:top-4">
              <PreviewPanel onExpand={() => setFullOpen(true)} onClose={() => setPanelOpen(false)} note={t("storefrontPages.preview.hint")}>
                <PagePreview
                  entries={rowDrafts.map((d) => ({ draft: d, status: statusOf(d) }))}
                  selectedKey={selectedKey}
                  refs={refs}
                  homeTiles={homeTiles}
                  products={products}
                  showAll={showAll}
                  onToggleAll={() => setShowAll((v) => !v)}
                />
              </PreviewPanel>
            </div>
          )}
        </div>
      )}

      <FullPreview
        open={fullOpen}
        onOpenChange={setFullOpen}
        title={t("storefrontPages.preview.title", { page: pageLabel })}
        unsaved={dirty}
        controls={
          <Button size="small" variant="secondary" aria-pressed={showAll} onClick={() => setShowAll((v) => !v)} data-testid="page-full-show-all">
            {showAll ? t("storefrontPages.preview.onlyLive") : t("storefrontPages.preview.includeAll")}
          </Button>
        }
      >
        {(device) => (
          <StorefrontFrame device={device} navItems={topBar}>
            <div className={device === "phone" ? "p-4" : "p-6"}>
              <PageSectionsView
                entries={rowDrafts.map((d) => ({ draft: d, status: statusOf(d) }))}
                selectedKey={selectedKey}
                refs={refs}
                homeTiles={homeTiles}
                products={products}
                showAll={showAll}
                size={device}
              />
            </div>
          </StorefrontFrame>
        )}
      </FullPreview>

      <SectionGallery open={galleryOpen} onOpenChange={setGalleryOpen} pageLabel={pageLabel} onPick={add} />

      {dirty && draft && (
        <section
          aria-label={t("storefrontPages.saveBar.label")}
          className="bg-ui-contrast-bg-base text-ui-contrast-fg-primary fixed bottom-5 left-1/2 z-20 flex max-w-[calc(100%-32px)] -translate-x-1/2 flex-wrap items-center gap-3 rounded-xl py-2 pl-4 pr-2 shadow-elevation-modal"
          data-testid="page-save-bar"
        >
          <Text size="small">{t("storefrontPages.saveBar.text", { title: titleOf(draft) })}</Text>
          <Button size="small" variant="secondary" onClick={discard} disabled={saveMutation.isPending}>
            {t("storefrontPages.saveBar.discard")}
          </Button>
          <Button size="small" onClick={() => void save()} isLoading={saveMutation.isPending} data-testid="page-save">
            {t("actions.save")}
          </Button>
        </section>
      )}

      <Prompt open={pending !== null} variant="confirmation">
        <Prompt.Content>
          <Prompt.Header>
            <Prompt.Title>{t("storefrontPages.switchConfirm.title", { title: draft ? titleOf(draft) : "" })}</Prompt.Title>
            <Prompt.Description>{t("storefrontPages.switchConfirm.body")}</Prompt.Description>
          </Prompt.Header>
          <Prompt.Footer>
            <Prompt.Cancel onClick={() => setPending(null)}>{t("storefrontPages.switchConfirm.keep")}</Prompt.Cancel>
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                const target = pending;
                discard();
                setPending(null);
                if (target) go(target);
              }}
            >
              {t("storefrontPages.saveBar.discard")}
            </Button>
            <Prompt.Action
              onClick={async () => {
                const target = pending;
                const ok = await save();
                setPending(null);
                if (ok && target) go(target);
              }}
            >
              {t("storefrontPages.switchConfirm.save")}
            </Prompt.Action>
          </Prompt.Footer>
        </Prompt.Content>
      </Prompt>
    </div>
  );
};
