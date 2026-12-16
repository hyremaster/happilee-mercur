import { ArrowDownMini, ArrowUpMini, MagnifyingGlass, Plus, XMarkMini } from "@medusajs/icons";
import { IconButton, Input, Label, Text } from "@medusajs/ui";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { useTranslation } from "react-i18next";

import { fetchQuery } from "@lib/client";

export type ProductRef = { id: string; title: string; thumbnail: string | null };

const FIELDS = "id,title,thumbnail";

/** Titles and thumbnails of the given products, for the picked list and the preview. */
export const usePickedProducts = (ids: string[]) =>
  useQuery<{ products: ProductRef[] }>({
    queryKey: ["vendor-page-products", ids],
    queryFn: () => fetchQuery("/vendor/products", { method: "GET", query: { id: ids, fields: FIELDS, limit: ids.length } }),
    enabled: ids.length > 0,
    placeholderData: keepPreviousData,
  });

/**
 * Products for a "Chosen by me" shelf: search the catalogue by name, add
 * results, and keep them in the order they should show.
 */
export const ProductPicker = ({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) => {
  const { t } = useTranslation();
  const searchId = useId();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setQ(search.trim()), 250);
    return () => clearTimeout(id);
  }, [search]);

  const { data: pickedData } = usePickedProducts(value);
  const { data: found, isFetching } = useQuery<{ products: ProductRef[] }>({
    queryKey: ["vendor-page-product-search", q],
    queryFn: () => fetchQuery("/vendor/products", { method: "GET", query: { q, fields: FIELDS, limit: 8 } }),
    enabled: q.length > 0,
  });

  const byId = new Map((pickedData?.products ?? []).map((p) => [p.id, p]));
  const titleOf = (id: string) => byId.get(id)?.title ?? id;
  const results = (found?.products ?? []).filter((p) => !value.includes(p.id));

  const move = (index: number, delta: -1 | 1) => {
    const next = [...value];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    onChange(next);
  };

  return (
    <div className="flex flex-col gap-2" data-testid="page-product-picker">
      <Label size="small" weight="plus" htmlFor={searchId}>
        {t("storefrontPages.shelf.products")}
      </Label>
      {value.length > 0 && (
        <ol className="flex max-w-[480px] flex-col gap-1">
          {value.map((id, index) => {
            const p = byId.get(id);
            return (
              <li key={id} className="border-ui-border-base flex items-center gap-2 rounded-md border py-1 pl-1 pr-1">
                <span className="bg-ui-bg-component size-8 shrink-0 overflow-hidden rounded">
                  {p?.thumbnail && <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />}
                </span>
                <Text size="small" className="min-w-0 flex-1 truncate">
                  {titleOf(id)}
                </Text>
                <IconButton size="small" variant="transparent" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t("storefrontPages.shelf.moveUp", { title: titleOf(id) })}>
                  <ArrowUpMini />
                </IconButton>
                <IconButton
                  size="small"
                  variant="transparent"
                  disabled={index === value.length - 1}
                  onClick={() => move(index, 1)}
                  aria-label={t("storefrontPages.shelf.moveDown", { title: titleOf(id) })}
                >
                  <ArrowDownMini />
                </IconButton>
                <IconButton size="small" variant="transparent" onClick={() => onChange(value.filter((x) => x !== id))} aria-label={t("storefrontPages.shelf.remove", { title: titleOf(id) })}>
                  <XMarkMini />
                </IconButton>
              </li>
            );
          })}
        </ol>
      )}
      <div className="relative max-w-[480px]">
        <Input
          id={searchId}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t("storefrontPages.shelf.search")}
          data-testid="page-product-search"
        />
        <MagnifyingGlass className="text-ui-fg-muted pointer-events-none absolute right-2 top-1/2 -translate-y-1/2" />
      </div>
      {q.length > 0 && (
        <div className="border-ui-border-base max-w-[480px] rounded-md border p-1" aria-live="polite">
          {isFetching && results.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle px-2 py-1.5">
              {t("storefrontPages.shelf.searching")}
            </Text>
          ) : results.length === 0 ? (
            <Text size="small" className="text-ui-fg-subtle px-2 py-1.5">
              {t("storefrontPages.shelf.noResults")}
            </Text>
          ) : (
            <ul className="flex flex-col">
              {results.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onChange([...value, p.id])}
                    className="hover:bg-ui-bg-base-hover flex w-full items-center gap-2 rounded px-1 py-1 text-left outline-none focus-visible:shadow-borders-focus"
                    aria-label={t("storefrontPages.shelf.add", { title: p.title })}
                  >
                    <span className="bg-ui-bg-component size-8 shrink-0 overflow-hidden rounded">
                      {p.thumbnail && <img src={p.thumbnail} alt="" className="h-full w-full object-cover" />}
                    </span>
                    <Text size="small" className="min-w-0 flex-1 truncate">
                      {p.title}
                    </Text>
                    <Plus className="text-ui-fg-muted" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Text size="xsmall" className="text-ui-fg-subtle">
        {t("storefrontPages.shelf.pickHint")}
      </Text>
    </div>
  );
};
