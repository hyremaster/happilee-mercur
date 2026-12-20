import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { Badge, Button, Checkbox, Container, Drawer, Heading, Input, Label, Select, Text, toast, usePrompt } from "@medusajs/ui";
import type { AttributeLibraryEntry } from "@mercurjs/types";

import { SingleColumnPage } from "@components/layout/pages";

import { useAttributeLibrary, useCategoryOptions, useDeleteAttribute, useSaveAttribute, type AttributeDraft } from "../_lib/workspace-api";

const TYPES = ["select", "multivalue", "unit", "toggle", "text_area", "color_picker"] as const;
const WITH_VALUES = new Set(["select", "multivalue", "color_picker"]);
const UNITS = ["mg", "g", "ml", "mcg", "IU", "%"];
type Tab = "all" | "marketplace" | "store";

const emptyDraft = (): AttributeDraft => ({ name: "", ui_component: "select", values: [], product_category_ids: [], is_required: false, is_filterable: true, unit: "mg" });

export const Component = () => {
  const { t } = useTranslation();
  const { data: library = [], isLoading } = useAttributeLibrary();
  const [tab, setTab] = useState<Tab>("all");
  const [editing, setEditing] = useState<{ entry: AttributeLibraryEntry | null; draft: AttributeDraft } | null>(null);
  const shown = library.filter((a) => tab === "all" || a.source === tab);

  const open = (entry: AttributeLibraryEntry | null) =>
    setEditing({
      entry,
      draft: entry
        ? { name: entry.name, ui_component: entry.ui_component, values: entry.values.map((v) => v.value), product_category_ids: entry.categories.map((c) => c.id), is_required: entry.is_required, is_filterable: entry.is_filterable, unit: "mg" }
        : emptyDraft(),
    });

  return (
    <SingleColumnPage>
      <Container className="flex flex-col gap-y-3 p-6">
        <Link to="/products" className="txt-compact-small text-ui-fg-interactive self-start">← {t("products.domain")}</Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-[720px]">
            <Heading>{t("productWorkspace.attrs.title")}</Heading>
            <Text size="small" className="text-ui-fg-subtle">{t("productWorkspace.attrs.intro")}</Text>
          </div>
          <Button size="small" onClick={() => open(null)}>{t("productWorkspace.attrs.new")}</Button>
        </div>
        <div role="tablist" aria-label={t("productWorkspace.attrs.sourceLabel")} className="flex gap-x-1">
          {(["all", "marketplace", "store"] as Tab[]).map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={tab === k}
              onClick={() => setTab(k)}
              className={`txt-compact-small border-b-2 px-3 py-2 ${tab === k ? "border-ui-fg-base font-medium" : "text-ui-fg-subtle border-transparent"}`}
            >
              {t(`productWorkspace.attrs.tabs.${k}`)} <span className="text-ui-fg-muted">{library.filter((a) => k === "all" || a.source === k).length}</span>
            </button>
          ))}
        </div>
      </Container>

      <Container className="overflow-x-auto p-0">
        {isLoading ? (
          <Text size="small" className="p-6">{t("productWorkspace.loading")}</Text>
        ) : shown.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle p-6">{t("productWorkspace.attrs.empty")}</Text>
        ) : (
          <table className="w-full min-w-[760px] border-separate border-spacing-0">
            <thead>
              <tr className="bg-ui-bg-subtle text-ui-fg-subtle txt-compact-small text-left">
                <th scope="col" className="w-[24%] px-4 py-2 font-normal">{t("productWorkspace.attrs.cols.name")}</th>
                <th scope="col" className="w-[14%] px-2 py-2 font-normal">{t("productWorkspace.attrs.cols.type")}</th>
                <th scope="col" className="w-[22%] px-2 py-2 font-normal">{t("productWorkspace.attrs.cols.values")}</th>
                <th scope="col" className="w-[18%] px-2 py-2 font-normal">{t("productWorkspace.attrs.cols.categories")}</th>
                <th scope="col" className="w-[10%] px-2 py-2 font-normal">{t("productWorkspace.attrs.cols.used")}</th>
                <th scope="col" className="w-[12%] px-4 py-2 font-normal">{t("productWorkspace.attrs.cols.onStore")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id} className="hover:bg-ui-bg-base-hover align-top" data-testid={`attribute-row-${a.id}`}>
                  <td className="border-ui-border-base border-t px-4 py-2.5">
                    <button type="button" onClick={() => open(a)} className="flex flex-col items-start text-left">
                      <Text size="small" weight="plus">{a.name}</Text>
                      <Badge size="2xsmall" color={a.source === "store" ? "green" : "grey"}>{t(`productWorkspace.attrs.source.${a.source}`)}</Badge>
                    </button>
                  </td>
                  <td className="border-ui-border-base txt-small text-ui-fg-subtle border-t px-2 py-3">{t(`productWorkspace.attrs.types.${a.ui_component}.label`, { defaultValue: a.ui_component })}</td>
                  <td className="border-ui-border-base txt-small text-ui-fg-subtle border-t px-2 py-3">
                    {a.values.length ? a.values.slice(0, 4).map((v) => v.value).join(", ") + (a.values.length > 4 ? ` +${a.values.length - 4}` : "") : "—"}
                  </td>
                  <td className="border-ui-border-base txt-small text-ui-fg-subtle border-t px-2 py-3">
                    {a.categories.length ? a.categories.slice(0, 2).map((c) => c.name).join(", ") + (a.categories.length > 2 ? ` +${a.categories.length - 2}` : "") : t("productWorkspace.attrs.noCategories")}
                  </td>
                  <td className={`border-ui-border-base txt-small border-t px-2 py-3 ${a.is_required && a.used_by < a.in_categories ? "text-ui-fg-error" : "text-ui-fg-subtle"}`}>
                    {a.in_categories ? t("productWorkspace.attrs.usedOf", { used: a.used_by, total: a.in_categories }) : "—"}
                  </td>
                  <td className="border-ui-border-base border-t px-4 py-3">
                    <span className="flex flex-wrap gap-1">
                      {a.is_required && <Badge size="2xsmall" color="red">{t("productWorkspace.attrs.required")}</Badge>}
                      {a.is_filterable && <Badge size="2xsmall" color="blue">{t("productWorkspace.attrs.filter")}</Badge>}
                      {!a.is_required && !a.is_filterable && <Badge size="2xsmall">{t("productWorkspace.attrs.pageOnly")}</Badge>}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Container>

      {editing && <AttributeDrawer entry={editing.entry} initial={editing.draft} onClose={() => setEditing(null)} />}
    </SingleColumnPage>
  );
};

const AttributeDrawer = ({ entry, initial, onClose }: { entry: AttributeLibraryEntry | null; initial: AttributeDraft; onClose: () => void }) => {
  const { t } = useTranslation();
  const prompt = usePrompt();
  const { data: categories = [] } = useCategoryOptions();
  const save = useSaveAttribute();
  const remove = useDeleteAttribute();
  const [d, setD] = useState<AttributeDraft>(initial);
  const [newValue, setNewValue] = useState("");
  const [catFilter, setCatFilter] = useState("");
  const readonly = entry?.source === "marketplace";
  const hasValues = WITH_VALUES.has(d.ui_component);
  const set = (patch: Partial<AttributeDraft>) => setD((x) => ({ ...x, ...patch }));
  const filteredCats = useMemo(() => categories.filter((c) => c.name.toLowerCase().includes(catFilter.trim().toLowerCase())), [categories, catFilter]);
  const saveOff = !d.name.trim() || (hasValues && d.values.length === 0) || d.product_category_ids.length === 0;

  const sample = d.ui_component === "unit" ? `650 ${d.unit ?? ""}` : d.ui_component === "toggle" ? t("productWorkspace.attrs.yes") : d.ui_component === "text_area" ? t("productWorkspace.attrs.sampleText") : d.values.slice(0, d.ui_component === "multivalue" ? 2 : 1).join(", ") || "—";
  const chips = d.ui_component === "unit" ? [`250 ${d.unit}`, `500 ${d.unit}`, `650 ${d.unit}`] : d.ui_component === "toggle" ? [t("productWorkspace.attrs.yes"), t("productWorkspace.attrs.no")] : d.values.slice(0, 4);

  const submit = async () => {
    try {
      const draft = { ...d, values: d.ui_component === "toggle" ? [] : d.values, is_filterable: d.ui_component === "text_area" ? false : d.is_filterable };
      await save.mutateAsync({ id: entry?.id, draft });
      toast.success(t(entry ? "productWorkspace.attrs.saved" : "productWorkspace.attrs.created"));
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  const del = async () => {
    if (!entry) return;
    const ok = await prompt({ title: t("general.areYouSure"), description: t("productWorkspace.attrs.deleteWarning", { name: entry.name }), confirmText: t("actions.delete"), cancelText: t("actions.cancel") });
    if (!ok) return;
    try {
      await remove.mutateAsync(entry.id);
      toast.success(t("productWorkspace.attrs.deleted", { name: entry.name }));
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <Drawer open onOpenChange={(o) => !o && onClose()}>
      <Drawer.Content>
        <Drawer.Header>
          <Drawer.Title>{entry ? entry.name : t("productWorkspace.attrs.new")}</Drawer.Title>
        </Drawer.Header>
        <Drawer.Body className="flex flex-col gap-y-4 overflow-y-auto">
          {readonly && <Text size="small" className="bg-ui-bg-subtle text-ui-fg-subtle rounded-lg p-3">{t("productWorkspace.attrs.readonlyNote")}</Text>}
          <div className="flex flex-col gap-y-1">
            <Label size="small" weight="plus" htmlFor="attr-name">{t("productWorkspace.attrs.cols.name")}</Label>
            <Input id="attr-name" size="small" value={d.name} disabled={readonly} onChange={(e) => set({ name: e.target.value })} placeholder={t("productWorkspace.attrs.namePlaceholder")} />
          </div>
          <fieldset className="flex flex-col gap-y-2" disabled={readonly || !!entry}>
            <legend className="txt-compact-small-plus mb-2">{t("productWorkspace.attrs.kind")}</legend>
            <div className="grid grid-cols-2 gap-2">
              {TYPES.map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={d.ui_component === k}
                  onClick={() => set({ ui_component: k, is_filterable: k === "text_area" ? false : d.is_filterable })}
                  className={`rounded-lg border px-3 py-2 text-left disabled:opacity-60 ${d.ui_component === k ? "border-ui-border-interactive bg-ui-bg-highlight" : "border-ui-border-base"}`}
                >
                  <Text size="small" weight="plus">{t(`productWorkspace.attrs.types.${k}.label`)}</Text>
                  <Text size="xsmall" className="text-ui-fg-subtle">{t(`productWorkspace.attrs.types.${k}.hint`)}</Text>
                </button>
              ))}
            </div>
            {entry && !readonly && <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.attrs.kindLocked")}</Text>}
          </fieldset>
          {hasValues && (
            <div className="flex flex-col gap-y-2">
              <Label size="small" weight="plus">{t("productWorkspace.attrs.choices")}</Label>
              <div className="flex flex-wrap gap-2">
                {d.values.map((v) => (
                  <Badge key={v} size="small" className="gap-x-1">
                    {v}
                    {!readonly && (
                      <button type="button" aria-label={t("productWorkspace.attrs.removeChoice", { value: v })} onClick={() => set({ values: d.values.filter((x) => x !== v) })}>✕</button>
                    )}
                  </Badge>
                ))}
              </div>
              {!readonly && (
                <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); const v = newValue.trim(); if (v && !d.values.includes(v)) set({ values: [...d.values, v] }); setNewValue(""); }}>
                  <Input size="small" value={newValue} onChange={(e) => setNewValue(e.target.value)} placeholder={t("productWorkspace.attrs.addChoice")} aria-label={t("productWorkspace.attrs.addChoice")} />
                  <Button size="small" variant="secondary" type="submit">{t("actions.add")}</Button>
                </form>
              )}
            </div>
          )}
          {d.ui_component === "unit" && (
            <div className="flex flex-col gap-y-1">
              <Label size="small" weight="plus">{t("productWorkspace.attrs.unit")}</Label>
              <Select size="small" value={d.unit ?? "mg"} onValueChange={(v) => set({ unit: v })} disabled={readonly}>
                <Select.Trigger><Select.Value /></Select.Trigger>
                <Select.Content>{UNITS.map((u) => <Select.Item key={u} value={u}>{u}</Select.Item>)}</Select.Content>
              </Select>
            </div>
          )}
          <div className="flex flex-col gap-y-2">
            <Label size="small" weight="plus">{t("productWorkspace.attrs.usedIn")}</Label>
            {!readonly && <Input size="small" type="search" value={catFilter} onChange={(e) => setCatFilter(e.target.value)} placeholder={t("productWorkspace.attrs.findCategory")} aria-label={t("productWorkspace.attrs.findCategory")} />}
            <div className="flex max-h-48 flex-wrap gap-2 overflow-y-auto">
              {(readonly ? categories.filter((c) => d.product_category_ids.includes(c.id)) : filteredCats).map((c) => {
                const on = d.product_category_ids.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={readonly}
                    aria-pressed={on}
                    onClick={() => set({ product_category_ids: on ? d.product_category_ids.filter((x) => x !== c.id) : [...d.product_category_ids, c.id] })}
                    className={`txt-compact-small rounded-full border px-3 py-1 ${on ? "border-ui-border-interactive bg-ui-bg-highlight text-ui-fg-interactive" : "border-ui-border-base text-ui-fg-subtle"}`}
                  >
                    {c.name}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="flex items-start gap-x-2">
            <Checkbox id="attr-required" checked={d.is_required} disabled={readonly} onCheckedChange={(v) => set({ is_required: v === true })} />
            <Label htmlFor="attr-required" size="small">
              <span className="font-medium">{t("productWorkspace.attrs.required")}</span>
              <span className="text-ui-fg-subtle block">{t("productWorkspace.attrs.requiredHint")}</span>
            </Label>
          </div>
          <div className="flex items-start gap-x-2">
            <Checkbox id="attr-filter" checked={d.is_filterable} disabled={readonly || d.ui_component === "text_area"} onCheckedChange={(v) => set({ is_filterable: v === true })} />
            <Label htmlFor="attr-filter" size="small">
              <span className="font-medium">{t("productWorkspace.attrs.filterLabel")}</span>
              <span className="text-ui-fg-subtle block">{t(d.ui_component === "text_area" ? "productWorkspace.attrs.filterTextHint" : "productWorkspace.attrs.filterHint")}</span>
            </Label>
          </div>
          <div className="bg-ui-bg-subtle flex flex-col gap-y-2 rounded-lg p-3">
            <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.attrs.preview")}</Text>
            <div className="bg-ui-bg-base border-ui-border-base grid grid-cols-[110px_1fr] gap-x-2 rounded-md border px-2 py-1.5">
              <Text size="small" className="text-ui-fg-subtle">{d.name || t("productWorkspace.attrs.namePlaceholder")}</Text>
              <Text size="small">{sample}</Text>
            </div>
            {d.is_filterable && d.ui_component !== "text_area" && (
              <div className="flex flex-wrap items-center gap-1">
                <Text size="xsmall" className="text-ui-fg-subtle">{t("productWorkspace.attrs.filterPreview")}</Text>
                {chips.length ? chips.map((c) => <Badge key={c} size="2xsmall">{c}</Badge>) : <Text size="xsmall" className="text-ui-fg-muted">{t("productWorkspace.attrs.addChoicesToSee")}</Text>}
              </div>
            )}
          </div>
        </Drawer.Body>
        <Drawer.Footer>
          {entry && !readonly && <Button size="small" variant="danger" className="mr-auto" onClick={() => void del()} isLoading={remove.isPending}>{t("actions.delete")}</Button>}
          <Button size="small" variant="secondary" onClick={onClose}>{t(readonly ? "actions.close" : "actions.cancel")}</Button>
          {!readonly && <Button size="small" onClick={() => void submit()} isLoading={save.isPending} disabled={saveOff}>{t("actions.save")}</Button>}
        </Drawer.Footer>
      </Drawer.Content>
    </Drawer>
  );
};
