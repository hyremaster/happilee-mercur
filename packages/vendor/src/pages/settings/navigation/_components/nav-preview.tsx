import { Container, Heading, Tabs, Text, clx } from "@medusajs/ui";
import { useTranslation } from "react-i18next";

export type PreviewNavItem = { id: string; label: string; selected: boolean };
export type PreviewColumn = { key: string; title: string; items: string[]; viewAll: boolean };
export type PreviewTile = { id: string; label: string; accent: string; imageUrl: string; selected: boolean };

type NavPreviewProps = {
  label: string;
  inNav: boolean;
  navItems: PreviewNavItem[];
  columns: PreviewColumn[];
  promoImageUrl: string;
  tiles: PreviewTile[];
};

/** A simplified storefront: the top bar with this category's mega menu, and the home tiles. */
export const NavPreview = ({ label, inNav, navItems, columns, promoImageUrl, tiles }: NavPreviewProps) => {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-2">
      <Container className="overflow-hidden p-0" data-testid="nav-preview">
        <Tabs defaultValue="mega">
          <div className="border-ui-border-base flex items-center justify-between gap-2 border-b px-3 py-2">
            <Heading level="h3">{t("storefrontNav.preview.title")}</Heading>
            <Tabs.List>
              <Tabs.Trigger value="mega">{t("storefrontNav.preview.megaTab")}</Tabs.Trigger>
              <Tabs.Trigger value="tiles">{t("storefrontNav.preview.tilesTab")}</Tabs.Trigger>
            </Tabs.List>
          </div>

          <Tabs.Content value="mega" className="bg-ui-bg-subtle p-3">
            <div className="flex flex-wrap gap-0.5 rounded-t-md bg-[#7F1D1D] px-2">
              {navItems.map((n) => (
                <span
                  key={n.id}
                  className={clx(
                    "border-b-2 px-1.5 text-[11px] font-medium leading-7 text-white",
                    n.selected ? "border-white" : "border-transparent opacity-80"
                  )}
                >
                  {n.label}
                </span>
              ))}
            </div>
            {inNav ? (
              <div className="border-ui-border-base bg-ui-bg-base flex gap-3 rounded-b-md border border-t-0 p-3">
                <div className="grid flex-1 grid-cols-2 gap-3">
                  {columns.length === 0 ? (
                    <Text size="xsmall" className="text-ui-fg-subtle col-span-2">
                      {t("storefrontNav.preview.noColumns")}
                    </Text>
                  ) : (
                    columns.map((col) => (
                      <div key={col.key} className="min-w-0">
                        <div className="mb-1 text-[11px] font-semibold leading-4">{col.title}</div>
                        {col.items.map((it) => (
                          <div key={`${col.key}-${it}`} className="text-ui-fg-subtle truncate text-[11px] leading-[18px]">
                            {it}
                          </div>
                        ))}
                        {col.viewAll && <div className="text-[11px] font-medium leading-[18px] text-[#B91C1C]">{t("storefrontNav.preview.viewAll")}</div>}
                      </div>
                    ))
                  )}
                </div>
                {promoImageUrl && (
                  <div className="flex w-24 shrink-0 flex-col gap-1">
                    <img src={promoImageUrl} alt="" className="aspect-[3/4] w-full rounded object-cover" />
                    <span className="text-center text-[10px] font-medium leading-[14px]">{t("storefrontNav.preview.shop", { label })}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="border-ui-border-base bg-ui-bg-base rounded-b-md border border-t-0 p-4">
                <Text size="xsmall" className="text-ui-fg-subtle">
                  {t("storefrontNav.preview.hidden", { label })}
                </Text>
              </div>
            )}
          </Tabs.Content>

          <Tabs.Content value="tiles" className="bg-ui-bg-subtle p-3">
            <div className="mb-2 text-xs font-semibold">{t("storefrontNav.preview.shopByCategory")}</div>
            {tiles.length === 0 ? (
              <Text size="xsmall" className="text-ui-fg-subtle">
                {t("storefrontNav.preview.noTiles")}
              </Text>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                {tiles.map((tile) => (
                  <div
                    key={tile.id}
                    className={clx(
                      "flex aspect-square flex-col items-center justify-end overflow-hidden rounded-md p-1.5",
                      tile.selected && "shadow-borders-interactive-with-active"
                    )}
                    style={{ background: tile.accent || "#F4F4F5" }}
                  >
                    {tile.imageUrl ? (
                      <img src={tile.imageUrl} alt="" className="mb-1 min-h-0 w-full flex-1 object-contain" />
                    ) : (
                      <span className="mb-1 text-center text-[10px] leading-[13px] text-[#A16207]">{t("storefrontNav.preview.noImage")}</span>
                    )}
                    <span className="text-center text-[11px] font-medium leading-[14px]">{tile.label}</span>
                  </div>
                ))}
              </div>
            )}
          </Tabs.Content>
        </Tabs>
      </Container>
      <Text size="xsmall" className="text-ui-fg-subtle px-1">
        {t("storefrontNav.preview.note")}
      </Text>
    </div>
  );
};
