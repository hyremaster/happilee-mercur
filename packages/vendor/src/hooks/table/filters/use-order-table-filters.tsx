import { DEFAULT_STORE_ORDER_STATUSES } from "@mercurjs/types";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";

import type { Filter } from "../../../components/table/data-table";
import { useStockLocations } from "../../api/stock-locations";

/**
 * @Deprecated This should only be used for the deprecated DataTable component
 */
export const useOrderTableFilters = (): Filter[] => {
  const { t } = useTranslation();

  const { stock_locations } = useStockLocations({
    limit: 100,
    fields: "id,name",
  });

  return useMemo(() => {
    const filters: Filter[] = [];

    if (stock_locations?.length) {
      filters.push({
        key: "stock_location_id",
        label: "Location",
        type: "select",
        multiple: true,
        searchable: true,
        options: stock_locations.map((loc) => ({
          label: loc.name,
          value: loc.id,
        })),
      });
    }

    filters.push({
      key: "store_status",
      label: "Order status",
      type: "select",
      multiple: true,
      searchable: false,
      options: DEFAULT_STORE_ORDER_STATUSES.map((s) => ({
        label: s.display_name,
        value: s.status,
      })),
    });

    const dateFilters: Filter[] = [
      { label: t("fields.createdAt"), key: "created_at" },
      { label: t("fields.updatedAt"), key: "updated_at" },
    ].map((f) => ({
      key: f.key,
      label: f.label,
      type: "date",
    }));

    filters.push(...dateFilters);

    return filters;
  }, [stock_locations, t]);
};
