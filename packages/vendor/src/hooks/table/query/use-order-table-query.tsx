import { HttpTypes } from "@medusajs/types";
import { useQueryParams } from "../../use-query-params";

type UseOrderTableQueryProps = {
  prefix?: string;
  pageSize?: number;
};

export const useOrderTableQuery = ({
  prefix,
  pageSize = 20,
}: UseOrderTableQueryProps) => {
  const queryObject = useQueryParams(
    [
      "offset",
      "q",
      "created_at",
      "updated_at",
      "region_id",
      "sales_channel_id",
      "stock_location_id",
      "store_status",
      "status_group",
      "payment_status",
      "fulfillment_status",
      "order",
    ],
    prefix,
  );

  const {
    offset,
    sales_channel_id,
    stock_location_id,
    store_status,
    status_group,
    created_at,
    updated_at,
    fulfillment_status,
    payment_status,
    region_id,
    q,
    order,
  } = queryObject;

  const searchParams = {
    limit: pageSize,
    offset: offset ? Number(offset) : 0,
    sales_channel_id: sales_channel_id?.split(","),
    stock_location_id: stock_location_id?.split(","),
    store_status: store_status?.split(","),
    status_group: status_group || undefined,
    fulfillment_status: fulfillment_status?.split(","),
    payment_status: payment_status?.split(","),
    created_at: created_at ? JSON.parse(created_at) : undefined,
    updated_at: updated_at ? JSON.parse(updated_at) : undefined,
    region_id: region_id?.split(","),
    order: order ? order : "-created_at",
    q,
  } as HttpTypes.AdminOrderFilters & {
    stock_location_id?: string[];
    store_status?: string[];
    status_group?: string;
  };

  return {
    searchParams,
    raw: queryObject,
  };
};
