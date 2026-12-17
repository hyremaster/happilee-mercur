import { useTranslation } from "react-i18next";
import type { ProductOverviewRow } from "@mercurjs/types";

import { initials } from "../../_lib/readiness";

/** The product's main photo, or a dashed "No photo" box. */
export const ProductThumb = ({ row, size }: { row: Pick<ProductOverviewRow, "thumbnail" | "title" | "image_count">; size: "small" | "medium" | "large" }) => {
  const { t } = useTranslation();
  const box = size === "small" ? "size-11 rounded-md" : size === "medium" ? "size-[72px] rounded-lg" : "h-32 w-full";
  if (row.thumbnail) {
    return <img src={row.thumbnail} alt="" className={`${box} bg-ui-bg-subtle shrink-0 object-cover`} />;
  }
  return (
    <span aria-hidden className={`${box} border-ui-border-strong text-ui-fg-muted txt-compact-xsmall flex shrink-0 items-center justify-center border border-dashed`}>
      {size === "small" ? initials(row.title) : t("productWorkspace.noPhoto")}
    </span>
  );
};
