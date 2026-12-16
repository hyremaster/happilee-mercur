import { Minus, Plus } from "@medusajs/icons";
import { Text, clx } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

import { StorefrontFrame, type PreviewDevice } from "@components/storefront-preview";

import type { PreviewColumn, PreviewTile } from "./nav-preview";

type NavFullPreviewProps = {
  device: PreviewDevice;
  /** Top bar categories, in order. */
  navItems: { id: string; label: string }[];
  /** The category whose menu is open. */
  menuFor: string;
  label: string;
  inNav: boolean;
  columns: PreviewColumn[];
  promoImageUrl: string;
  tiles: PreviewTile[];
};

/** The storefront at full size: the top bar with one category's menu open, then the home tiles. */
export const NavFullPreview = ({ device, navItems, menuFor, label, inNav, columns, promoImageUrl, tiles }: NavFullPreviewProps) => {
  const { t } = useTranslation();
  const phone = device === "phone";

  const menu = !inNav ? (
    <Text size="small" className="text-ui-fg-subtle px-6 py-5">
      {t("storefrontNav.preview.hidden", { label })}
    </Text>
  ) : phone ? (
    <ul className="m-0 list-none p-0" data-testid="nav-full-phone-menu">
      {navItems.map((n) => {
        const open = n.id === menuFor;
        return (
          <li key={n.id} className="border-ui-border-base border-b">
            <div className={clx("flex items-center justify-between px-4 py-3", open && "bg-ui-bg-subtle font-semibold")}>
              <span>{n.label}</span>
              {open ? <Minus className="text-ui-fg-muted" /> : <Plus className="text-ui-fg-muted" />}
            </div>
            {open && (
              <div className="flex flex-col gap-3 px-6 pb-4 pt-1">
                {columns.map((col) => (
                  <div key={col.key}>
                    <div className="text-ui-fg-subtle mb-1 text-xs font-semibold uppercase">{col.title}</div>
                    {col.items.map((it) => (
                      <div key={`${col.key}-${it}`} className="leading-7">
                        {it}
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  ) : (
    <div className="border-ui-border-base flex gap-6 border-b px-6 py-5 shadow-elevation-card-rest" data-testid="nav-full-mega">
      <div className="grid flex-1 grid-cols-3 gap-6">
        {columns.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle col-span-3">
            {t("storefrontNav.preview.noColumns")}
          </Text>
        ) : (
          columns.map((col) => (
            <div key={col.key} className="min-w-0">
              <div className="mb-1.5 font-semibold">{col.title}</div>
              {col.items.map((it) => (
                <div key={`${col.key}-${it}`} className="text-ui-fg-subtle truncate leading-7">
                  {it}
                </div>
              ))}
              {col.viewAll && <div className="mt-1 font-medium text-[#B91C1C]">{t("storefrontNav.preview.viewAll")}</div>}
            </div>
          ))
        )}
      </div>
      {promoImageUrl && (
        <div className="flex w-48 shrink-0 flex-col gap-1.5">
          <img src={promoImageUrl} alt="" className="aspect-[3/4] w-full rounded-lg object-cover" />
          <span className="text-center text-sm font-medium">{t("storefrontNav.preview.shop", { label })}</span>
        </div>
      )}
    </div>
  );

  return (
    <StorefrontFrame device={device} navItems={navItems.map((n) => ({ ...n, selected: n.id === menuFor }))}>
      {menu}
      <div className={clx("flex flex-col gap-3", phone ? "p-4" : "p-6")}>
        <div className="text-lg font-semibold">{t("storefrontNav.preview.shopByCategory")}</div>
        {tiles.length === 0 ? (
          <Text size="small" className="text-ui-fg-subtle">
            {t("storefrontNav.preview.noTiles")}
          </Text>
        ) : (
          <div className={clx("grid gap-3", phone ? "grid-cols-3" : "grid-cols-6")}>
            {tiles.map((tile) => (
              <div
                key={tile.id}
                className={clx("flex aspect-square flex-col items-center justify-end overflow-hidden rounded-xl p-2", tile.selected && "shadow-borders-interactive-with-active")}
                style={{ background: tile.accent || "#F4F4F5" }}
              >
                {tile.imageUrl && <img src={tile.imageUrl} alt="" className="mb-1 min-h-0 w-full flex-1 object-contain" />}
                <span className="text-center text-xs font-medium">{tile.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </StorefrontFrame>
  );
};
