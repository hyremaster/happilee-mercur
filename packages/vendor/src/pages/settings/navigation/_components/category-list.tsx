import { ExclamationCircle } from "@medusajs/icons";
import { Container, Heading, Switch, Text, Tooltip, clx } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { SortableList } from "@components/common/sortable-list";

import { AddCategory } from "./add-category";

export type CategoryRow = {
  id: string;
  name: string;
  label: string;
  inNav: boolean;
  inTiles: boolean;
  empty: boolean;
  dirty: boolean;
};

type CategoryListProps = {
  rows: CategoryRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  onReorder: (ids: string[]) => void;
  onToggleNav: (id: string, value: boolean) => void;
  onToggleTiles: (id: string, value: boolean) => void;
  onCreated: (id: string) => void;
};

/**
 * Every top-level category, in top bar order. Dragging and the two switches
 * save straight away; picking a row opens it in the editor.
 */
export const CategoryList = ({
  rows,
  selectedId,
  onSelect,
  onReorder,
  onToggleNav,
  onToggleTiles,
  onCreated,
}: CategoryListProps) => {
  const { t } = useTranslation();

  return (
    <Container className="flex flex-col p-0" data-testid="nav-category-list">
      <div className="border-ui-border-base border-b px-4 py-3">
        <Heading level="h2">{t("storefrontNav.list.title")}</Heading>
        <Text size="xsmall" className="text-ui-fg-subtle">
          {t("storefrontNav.list.hint")}
        </Text>
      </div>
      <div className="text-ui-fg-muted grid grid-cols-[minmax(0,1fr)_52px_52px] whitespace-nowrap px-4 pt-2 text-[11px] font-medium uppercase">
        <span className="pl-8">{t("storefrontNav.list.name")}</span>
        <span className="text-center">{t("storefrontNav.list.topBar")}</span>
        <span className="text-center">{t("storefrontNav.list.tile")}</span>
      </div>
      <div className="px-2 pb-2">
        {rows.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle px-2 py-3">
            {t("storefrontNav.noCategories")}
          </Text>
        ) : (
          <SortableList
            items={rows}
            onChange={(next) => onReorder(next.map((r) => r.id))}
            renderItem={(row) => (
              <SortableList.Item
                id={row.id}
                className={clx(
                  "grid grid-cols-[28px_minmax(0,1fr)_52px_52px] items-center rounded-md px-1",
                  row.id === selectedId && "bg-ui-bg-base-pressed shadow-borders-base"
                )}
              >
                <SortableList.DragHandle />
                <button
                  type="button"
                  onClick={() => onSelect(row.id)}
                  aria-current={row.id === selectedId ? "true" : undefined}
                  className="flex min-h-[40px] min-w-0 flex-col justify-center px-1 text-left outline-none focus-visible:shadow-borders-focus"
                  data-testid={`nav-row-${row.id}`}
                >
                  <span className="txt-compact-small-plus text-ui-fg-base flex items-center gap-1.5 truncate">
                    <span className="truncate">{row.label}</span>
                    {row.dirty && (
                      <Tooltip content={t("storefrontNav.list.unsaved")}>
                        <span className="bg-ui-fg-interactive size-1.5 shrink-0 rounded-full" />
                      </Tooltip>
                    )}
                  </span>
                  {row.empty && (
                    <span className="text-ui-tag-orange-text flex items-center gap-1 text-[11px] leading-4">
                      <ExclamationCircle className="size-3" />
                      {t("storefrontNav.list.noProducts")}
                    </span>
                  )}
                </button>
                <span className="flex justify-center">
                  <Switch
                    size="small"
                    checked={row.inNav}
                    onCheckedChange={(v) => onToggleNav(row.id, v)}
                    aria-label={t(row.inNav ? "storefrontNav.list.hideNav" : "storefrontNav.list.showNav", { label: row.label })}
                  />
                </span>
                <span className="flex justify-center">
                  <Switch
                    size="small"
                    checked={row.inTiles}
                    onCheckedChange={(v) => onToggleTiles(row.id, v)}
                    aria-label={t(row.inTiles ? "storefrontNav.list.hideTile" : "storefrontNav.list.showTile", { label: row.label })}
                  />
                </span>
              </SortableList.Item>
            )}
          />
        )}
      </div>
      <div className="border-ui-border-base border-t px-4 py-3">
        <AddCategory existing={rows.map((r) => ({ name: r.name }))} onCreated={onCreated} />
      </div>
    </Container>
  );
};
