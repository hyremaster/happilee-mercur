import { BarsThree, MagnifyingGlass, ShoppingCart } from "@medusajs/icons";
import { clx } from "@medusajs/ui";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import type { PreviewDevice } from "./full-preview";

export type FrameNavItem = { id: string; label: string; selected: boolean };

/** The top of a storefront page: store name, search and cart, then the top bar on a computer. */
export const StorefrontFrame = ({ device, navItems, children }: { device: PreviewDevice; navItems: FrameNavItem[]; children: ReactNode }) => {
  const { t } = useTranslation();
  const phone = device === "phone";
  return (
    <div>
      <div className="border-ui-border-base flex items-center gap-3 border-b px-4 py-3">
        {phone && <BarsThree className="text-ui-fg-subtle shrink-0" />}
        <span className="shrink-0 font-semibold text-[#7F1D1D]">{t("storefrontPreview.storeName")}</span>
        <span className="border-ui-border-base text-ui-fg-muted flex h-9 min-w-0 flex-1 items-center gap-2 rounded-full border px-3">
          <MagnifyingGlass className="shrink-0" />
          <span className="truncate">{t("storefrontPreview.search")}</span>
        </span>
        <ShoppingCart className="text-ui-fg-subtle shrink-0" aria-label={t("storefrontPreview.cart")} />
      </div>
      {!phone && navItems.length > 0 && (
        <div className="flex flex-wrap gap-1 bg-[#7F1D1D] px-4">
          {navItems.map((n) => (
            <span
              key={n.id}
              className={clx("border-b-[3px] px-2.5 text-[13px] font-medium leading-10 text-white", n.selected ? "border-white" : "border-transparent opacity-85")}
            >
              {n.label}
            </span>
          ))}
        </div>
      )}
      {children}
    </div>
  );
};
