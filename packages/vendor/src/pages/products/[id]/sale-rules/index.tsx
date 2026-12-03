// Route: /products/:id/sale-rules
import { Heading } from "@medusajs/ui";
import { useTranslation } from "react-i18next";
import { useParams } from "react-router-dom";

import { Skeleton } from "@components/common/skeleton";
import { RouteDrawer } from "@components/modals";
import { useProduct } from "@hooks/api/products";
import { useProductSaleRules } from "../_components/product-sale-rules-section/use-sale-rules";
import { ProductSaleRulesForm } from "./product-sale-rules-form";

export const Component = () => {
  const { id } = useParams();
  const { t } = useTranslation();
  const { data, isPending, isError, error } = useProductSaleRules(id!);
  const { product } = useProduct(id!, { fields: "title" });

  if (isError) {
    throw error;
  }

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>{t("products.saleRules.edit.header")}</Heading>
        </RouteDrawer.Title>
      </RouteDrawer.Header>
      {!isPending && data && product ? (
        <ProductSaleRulesForm productId={id!} productTitle={product.title} rules={data} />
      ) : (
        <RouteDrawer.Body>
          <div className="flex flex-col gap-y-4" data-testid="sale-rules-loading">
            {Array.from({ length: 5 }, (_, i) => (
              <div key={i} className="flex flex-col gap-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-8 w-full" />
              </div>
            ))}
          </div>
        </RouteDrawer.Body>
      )}
    </RouteDrawer>
  );
};
