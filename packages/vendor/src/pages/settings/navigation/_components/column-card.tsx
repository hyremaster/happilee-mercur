import { ArrowDownMini, ArrowUpMini, ChevronDownMini, ExclamationCircle, Trash, XMarkMini } from "@medusajs/icons";
import { MegaMenuMode, MegaMenuSourceType, MegaMenuTargetType } from "@mercurjs/types";
import { Button, Checkbox, IconButton, Input, Label, Select, Switch, Text, clx } from "@medusajs/ui";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  MAX_ITEMS,
  MIN_ITEMS,
  SOURCE_LABEL,
  effectiveMode,
  sectionProblem,
  sectionSummary,
  targetTypeFor,
  type AttributeRef,
  type BrandRef,
  type ItemDraft,
  type NavSubcategoryRef,
  type SectionDraft,
} from "./nav-draft";

type ColumnCardProps = {
  section: SectionDraft;
  open: boolean;
  isFirst: boolean;
  isLast: boolean;
  subcategories: NavSubcategoryRef[];
  brands: BrandRef[];
  attributes: AttributeRef[];
  onToggle: () => void;
  onChange: (next: SectionDraft) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
};

const SOURCES = [
  MegaMenuSourceType.SUBCATEGORIES,
  MegaMenuSourceType.BRANDS,
  MegaMenuSourceType.ATTRIBUTE_VALUES,
  MegaMenuSourceType.CUSTOM_LINKS,
];

let itemSeq = 1;

/** One mega-menu column: a summary line that opens into plain-language questions. */
export const ColumnCard = ({
  section,
  open,
  isFirst,
  isLast,
  subcategories,
  brands,
  attributes,
  onToggle,
  onChange,
  onMove,
  onRemove,
}: ColumnCardProps) => {
  const { t } = useTranslation();
  const titleId = useId();
  const [confirming, setConfirming] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");

  const mode = effectiveMode(section);
  const isLinks = section.source_type === MegaMenuSourceType.CUSTOM_LINKS;
  const problem = sectionProblem(section);
  const attr = attributes.find(
    (a) => a.handle.toLowerCase() === section.attribute_handle.trim().toLowerCase()
  );

  const options: { id: string; label: string }[] =
    section.source_type === MegaMenuSourceType.BRANDS
      ? brands.map((b) => ({ id: b.id, label: b.name }))
      : section.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES
        ? [...(attr?.possible_values ?? [])].sort((a, b) => a.rank - b.rank).map((v) => ({ id: v.id, label: v.value }))
        : subcategories.map((s) => ({ id: s.id, label: s.name }));
  const labelOf = (it: ItemDraft) =>
    it.label_override.trim() ||
    (it.target_type === MegaMenuTargetType.URL ? it.href_override : options.find((o) => o.id === it.target_id)?.label) ||
    t("storefrontNav.columns.unknownItem");
  const chosen = new Set(section.items.map((i) => i.target_id));
  const addable = options.filter((o) => !chosen.has(o.id));

  const set = (patch: Partial<SectionDraft>) => onChange({ ...section, ...patch });
  const addItem = (item: Omit<ItemDraft, "key">) =>
    set({ items: [...section.items, { ...item, key: `new-item-${itemSeq++}` }] });

  return (
    <div className={clx("border-ui-border-base rounded-lg border", open ? "bg-ui-bg-base" : "bg-ui-bg-subtle")} data-testid="nav-column">
      <div className="flex items-center gap-1 py-1 pl-3 pr-1">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-[40px] min-w-0 flex-1 items-center gap-2 text-left outline-none focus-visible:shadow-borders-focus"
        >
          <ChevronDownMini className={clx("text-ui-fg-muted shrink-0 transition-transform", !open && "-rotate-90")} />
          <span className="flex min-w-0 flex-col">
            <span className="txt-compact-small-plus truncate">{section.title || t("storefrontNav.columns.untitled")}</span>
            <span className="text-ui-fg-subtle txt-compact-xsmall truncate">{sectionSummary(section)}</span>
          </span>
          {problem && <ExclamationCircle className="text-ui-tag-orange-icon shrink-0" />}
        </button>
        <IconButton size="small" variant="transparent" disabled={isFirst} onClick={() => onMove(-1)} aria-label={t("storefrontNav.columns.moveUp")}>
          <ArrowUpMini />
        </IconButton>
        <IconButton size="small" variant="transparent" disabled={isLast} onClick={() => onMove(1)} aria-label={t("storefrontNav.columns.moveDown")}>
          <ArrowDownMini />
        </IconButton>
        <IconButton size="small" variant="transparent" onClick={() => setConfirming(true)} aria-label={t("storefrontNav.columns.remove")}>
          <Trash />
        </IconButton>
      </div>

      {confirming && (
        <div className="border-ui-border-base bg-ui-bg-subtle flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2">
          <Text size="small" className="text-ui-fg-error">
            {t("storefrontNav.columns.removeConfirm", { title: section.title || t("storefrontNav.columns.untitled") })}
          </Text>
          <span className="flex gap-2">
            <Button size="small" variant="secondary" onClick={() => setConfirming(false)}>
              {t("storefrontNav.columns.keep")}
            </Button>
            <Button size="small" variant="danger" onClick={onRemove}>
              {t("storefrontNav.columns.remove")}
            </Button>
          </span>
        </div>
      )}

      {open && (
        <div className="border-ui-border-base flex flex-col gap-4 border-t p-3">
          <div className="flex max-w-[320px] flex-col gap-1">
            <Label size="small" weight="plus" htmlFor={titleId}>
              {t("storefrontNav.columns.heading")}
            </Label>
            <Input id={titleId} size="small" value={section.title} onChange={(e) => set({ title: e.target.value })} />
          </div>

          <div className="flex flex-col gap-1.5">
            <Text size="small" weight="plus">
              {t("storefrontNav.columns.whatToList")}
            </Text>
            <fieldset className="flex flex-wrap gap-1.5 m-0 min-w-0 border-0 p-0"><legend className="sr-only">{t("storefrontNav.columns.whatToList")}</legend>
              {SOURCES.map((source) => {
                const on = section.source_type === source;
                return (
                  <button
                    key={source}
                    type="button"
                                        aria-pressed={on}
                    onClick={() =>
                      set({
                        source_type: source,
                        items: [],
                        attribute_handle: source === MegaMenuSourceType.ATTRIBUTE_VALUES ? section.attribute_handle || attributes[0]?.handle || "" : "",
                        mode: source === MegaMenuSourceType.CUSTOM_LINKS ? MegaMenuMode.CURATED : section.mode,
                      })
                    }
                    className={clx(
                      "txt-compact-small-plus min-h-[32px] rounded-full border px-3 outline-none focus-visible:shadow-borders-focus",
                      on ? "border-ui-fg-base bg-ui-fg-base text-ui-fg-on-inverted" : "border-ui-border-base bg-ui-bg-base text-ui-fg-base"
                    )}
                  >
                    {SOURCE_LABEL[source]}
                  </button>
                );
              })}
            </fieldset>
          </div>

          {section.source_type === MegaMenuSourceType.ATTRIBUTE_VALUES && (
            <div className="flex max-w-[320px] flex-col gap-1">
              <Label size="small" weight="plus">
                {t("storefrontNav.columns.whichFilter")}
              </Label>
              <Select size="small" value={section.attribute_handle} onValueChange={(v) => set({ attribute_handle: v, items: [] })}>
                <Select.Trigger>
                  <Select.Value placeholder={t("storefrontNav.selectAttribute")} />
                </Select.Trigger>
                <Select.Content>
                  {attributes.map((a) => (
                    <Select.Item key={a.id} value={a.handle}>
                      {a.name}
                    </Select.Item>
                  ))}
                </Select.Content>
              </Select>
            </div>
          )}

          {!isLinks && (
            <div className="flex flex-col gap-1.5">
              <Text size="small" weight="plus">
                {t("storefrontNav.columns.howToPick")}
              </Text>
              <fieldset className="grid max-w-[560px] grid-cols-1 gap-2 sm:grid-cols-2 m-0 min-w-0 border-0 p-0"><legend className="sr-only">{t("storefrontNav.columns.howToPick")}</legend>
                {[
                  { value: MegaMenuMode.AUTO, title: t("storefrontNav.columns.auto"), body: t("storefrontNav.columns.autoHint") },
                  { value: MegaMenuMode.CURATED, title: t("storefrontNav.columns.manual"), body: t("storefrontNav.columns.manualHint") },
                ].map((opt) => {
                  const on = mode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                                            aria-pressed={on}
                      onClick={() => set({ mode: opt.value })}
                      className={clx(
                        "rounded-lg border px-3 py-2 text-left outline-none focus-visible:shadow-borders-focus",
                        on ? "border-ui-fg-interactive shadow-borders-interactive-with-active" : "border-ui-border-base"
                      )}
                    >
                      <span className="txt-compact-small-plus block">{opt.title}</span>
                      <span className="text-ui-fg-subtle txt-compact-xsmall block">{opt.body}</span>
                    </button>
                  );
                })}
              </fieldset>
            </div>
          )}

          {mode === MegaMenuMode.AUTO && (
            <div className="flex items-center gap-2">
              <Text size="small" weight="plus">
                {t("storefrontNav.columns.showUpTo")}
              </Text>
              <span className="border-ui-border-base inline-flex items-center overflow-hidden rounded-md border">
                <IconButton
                  size="small"
                  variant="transparent"
                  disabled={section.max_items <= MIN_ITEMS}
                  onClick={() => set({ max_items: Math.max(MIN_ITEMS, section.max_items - 1) })}
                  aria-label={t("storefrontNav.columns.fewer")}
                >
                  −
                </IconButton>
                <span className="txt-compact-small-plus min-w-[32px] text-center">{section.max_items}</span>
                <IconButton
                  size="small"
                  variant="transparent"
                  disabled={section.max_items >= MAX_ITEMS}
                  onClick={() => set({ max_items: Math.min(MAX_ITEMS, section.max_items + 1) })}
                  aria-label={t("storefrontNav.columns.more")}
                >
                  +
                </IconButton>
              </span>
              <Text size="small" className="text-ui-fg-subtle">
                {t("storefrontNav.columns.items")}
              </Text>
            </div>
          )}

          {mode === MegaMenuMode.CURATED && (
            <div className="flex flex-col gap-2">
              <Text size="small" weight="plus">
                {t("storefrontNav.columns.itemsInOrder")}
              </Text>
              <div className="flex flex-wrap gap-1.5">
                {section.items.map((it) => (
                  <span key={it.key} className="bg-ui-bg-component border-ui-border-base txt-compact-small inline-flex min-h-[28px] items-center gap-1 rounded-full border pl-3 pr-1">
                    {labelOf(it)}
                    <IconButton
                      size="2xsmall"
                      variant="transparent"
                      onClick={() => set({ items: section.items.filter((x) => x.key !== it.key) })}
                      aria-label={t("storefrontNav.columns.removeItem", { label: labelOf(it) })}
                    >
                      <XMarkMini />
                    </IconButton>
                  </span>
                ))}
                {problem === "noItems" && (
                  <Text size="xsmall" className="text-ui-tag-orange-text self-center">
                    {t("storefrontNav.columns.needsItems")}
                  </Text>
                )}
              </div>

              {isLinks ? (
                <form
                  className="flex flex-wrap items-end gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!linkLabel.trim() || !linkUrl.trim()) return;
                    addItem({ target_type: MegaMenuTargetType.URL, target_id: "", label_override: linkLabel.trim(), href_override: linkUrl.trim() });
                    setLinkLabel("");
                    setLinkUrl("");
                  }}
                >
                  <Input size="small" className="w-[160px]" placeholder={t("storefrontNav.columns.linkText")} aria-label={t("storefrontNav.columns.linkText")} value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} />
                  <Input size="small" className="w-[200px]" placeholder="/offers" aria-label={t("storefrontNav.columns.linkUrl")} value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
                  <Button size="small" variant="secondary" type="submit" disabled={!linkLabel.trim() || !linkUrl.trim()}>
                    {t("storefrontNav.columns.addLink")}
                  </Button>
                </form>
              ) : addable.length > 0 ? (
                <div className="max-w-[320px]">
                  <Select
                    size="small"
                    value=""
                    onValueChange={(v) => addItem({ target_type: targetTypeFor(section.source_type), target_id: v, label_override: "", href_override: "" })}
                  >
                    <Select.Trigger>
                      <Select.Value placeholder={t("storefrontNav.columns.addItem")} />
                    </Select.Trigger>
                    <Select.Content>
                      {addable.map((o) => (
                        <Select.Item key={o.id} value={o.id}>
                          {o.label}
                        </Select.Item>
                      ))}
                    </Select.Content>
                  </Select>
                </div>
              ) : (
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {options.length === 0 ? t("storefrontNav.columns.nothingToPick") : t("storefrontNav.columns.allPicked")}
                </Text>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
            <label className="txt-compact-small flex items-center gap-2">
              <Checkbox checked={section.show_view_all} onCheckedChange={(v) => set({ show_view_all: v === true })} />
              {t("storefrontNav.columns.viewAll")}
            </label>
            <label className="txt-compact-small flex items-center gap-2">
              <Switch size="small" checked={section.is_active} onCheckedChange={(v) => set({ is_active: v })} />
              {t("storefrontNav.columns.visible")}
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
