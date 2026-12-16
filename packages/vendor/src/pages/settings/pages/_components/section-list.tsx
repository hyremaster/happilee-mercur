import { StorefrontSectionType } from "@mercurjs/types";
import { BuildingStorefront, Photo, Plus, ShoppingBag, SquaresPlus, Tag, Window } from "@medusajs/icons";
import { Badge, Button, Container, Heading, Switch, Text, Tooltip, clx } from "@medusajs/ui";
import type { ComponentType } from "react";
import { useTranslation } from "react-i18next";

import { SortableList } from "@components/common/sortable-list";

import type { SectionStatus } from "./section-draft";

export const TYPE_ICON: Record<StorefrontSectionType, ComponentType<{ className?: string }>> = {
  [StorefrontSectionType.HERO_BANNER]: Photo,
  [StorefrontSectionType.PROMO_BANNER]: Window,
  [StorefrontSectionType.CATEGORY_TILES]: SquaresPlus,
  [StorefrontSectionType.ATTRIBUTE_TILES]: Tag,
  [StorefrontSectionType.BRAND_STRIP]: BuildingStorefront,
  [StorefrontSectionType.PRODUCT_RAIL]: ShoppingBag,
};

export type RowStatus = SectionStatus | { kind: "new" };

export type SectionRow = {
  /** The section id, or `new:<n>` for one not saved yet. */
  id: string;
  saved: boolean;
  type: StorefrontSectionType;
  title: string;
  status: RowStatus;
  visible: boolean;
  dirty: boolean;
};

const STATUS_COLOR: Record<RowStatus["kind"], "green" | "grey" | "blue" | "red" | "orange"> = {
  live: "green",
  hidden: "grey",
  scheduled: "blue",
  ended: "red",
  new: "orange",
};

export const useStatusText = () => {
  const { t, i18n } = useTranslation();
  return (status: RowStatus) => {
    if (status.kind === "scheduled") {
      const date = new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" }).format(new Date(status.at));
      return t("storefrontPages.status.scheduled", { date });
    }
    return t(`storefrontPages.status.${status.kind}`);
  };
};

export const StatusBadge = ({ status }: { status: RowStatus }) => {
  const text = useStatusText();
  return (
    <Badge size="2xsmall" color={STATUS_COLOR[status.kind]}>
      {text(status)}
    </Badge>
  );
};

type SectionListProps = {
  pageLabel: string;
  rows: SectionRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReorder: (ids: string[]) => void;
  onToggle: (id: string, visible: boolean) => void;
  onAdd: () => void;
};

/**
 * The page's sections, top to bottom. Dragging and the switch save straight
 * away; picking a row opens it in the editor.
 */
export const SectionList = ({ pageLabel, rows, selectedId, onSelect, onReorder, onToggle, onAdd }: SectionListProps) => {
  const { t } = useTranslation();

  return (
    <Container className="flex flex-col p-0" data-testid="page-section-list">
      <div className="border-ui-border-base border-b px-4 py-3">
        <Heading level="h2">{t("storefrontPages.list.title", { page: pageLabel })}</Heading>
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("storefrontPages.list.hint")}
        </Text>
      </div>
      <div className="px-2 py-2">
        {rows.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle px-2 py-3">
            {t("storefrontPages.list.empty")}
          </Text>
        ) : (
          <SortableList
            items={rows}
            onChange={(next) => onReorder(next.map((r) => r.id))}
            renderItem={(row) => {
              const Icon = TYPE_ICON[row.type];
              return (
                <SortableList.Item
                  id={row.id}
                  className={clx(
                    "grid grid-cols-[28px_28px_minmax(0,1fr)_44px] items-center gap-1 rounded-md px-1",
                    row.id === selectedId && "bg-ui-bg-base-pressed shadow-borders-base"
                  )}
                >
                  <SortableList.DragHandle />
                  <span className="bg-ui-bg-component text-ui-fg-subtle flex size-7 items-center justify-center rounded-md">
                    <Icon />
                  </span>
                  <button
                    type="button"
                    onClick={() => onSelect(row.id)}
                    aria-current={row.id === selectedId ? "true" : undefined}
                    className="flex min-h-[44px] min-w-0 flex-col justify-center px-1 text-left outline-none focus-visible:shadow-borders-focus"
                    data-testid={`page-row-${row.id}`}
                  >
                    <span className="txt-compact-small-plus text-ui-fg-base flex items-center gap-1.5">
                      <span className="truncate">{row.title}</span>
                      {row.dirty && (
                        <Tooltip content={t("storefrontPages.list.unsaved")}>
                          <span className="bg-ui-fg-interactive size-1.5 shrink-0 rounded-full" />
                        </Tooltip>
                      )}
                    </span>
                    <span className="text-ui-fg-subtle flex min-w-0 items-center gap-1.5 text-[11px] leading-4">
                      <span className="truncate">{t(`storefrontPages.types.${row.type}`)}</span>
                      <StatusBadge status={row.status} />
                    </span>
                  </button>
                  <span className="flex justify-center">
                    {row.saved ? (
                      <Switch
                        size="small"
                        checked={row.visible}
                        onCheckedChange={(v) => onToggle(row.id, v)}
                        aria-label={t(row.visible ? "storefrontPages.list.hide" : "storefrontPages.list.show", { title: row.title })}
                      />
                    ) : (
                      <Tooltip content={t("storefrontPages.list.notSaved")}>
                        <span className="bg-ui-tag-orange-icon size-1.5 rounded-full" />
                      </Tooltip>
                    )}
                  </span>
                </SortableList.Item>
              );
            }}
          />
        )}
      </div>
      <div className="border-ui-border-base border-t px-4 py-3">
        <Button type="button" variant="secondary" className="w-full" onClick={onAdd} data-testid="page-add-section">
          <Plus />
          {t("storefrontPages.list.add")}
        </Button>
      </div>
    </Container>
  );
};
