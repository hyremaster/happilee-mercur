import { useTranslation } from "react-i18next";
import type { ProductOverviewRow } from "@mercurjs/types";

/** One line saying what a product still needs, as the list shows it. */
export const useReadinessText = () => {
  const { t } = useTranslation();
  const list = (keys: string[]) => {
    const words = keys.map((k) => t(`productWorkspace.missing.${k}`));
    return words.length < 2 ? words.join("") : t("productWorkspace.joinAnd", { list: words.slice(0, -1).join(", "), last: words[words.length - 1] });
  };
  return (r: Pick<ProductOverviewRow, "is_live" | "missing_required" | "missing_recommended">) => {
    if (r.missing_required.length) return t(r.is_live ? "productWorkspace.ready.liveNeeds" : "productWorkspace.ready.needs", { list: list(r.missing_required) });
    if (r.missing_recommended.length) return t(r.is_live ? "productWorkspace.ready.liveSoft" : "productWorkspace.ready.canGoLiveSoft", { list: r.missing_recommended.map((k) => t(`productWorkspace.soft.${k}`)).join(", ") });
    return t(r.is_live ? "productWorkspace.ready.complete" : "productWorkspace.ready.ready");
  };
};
