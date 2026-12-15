// Route: /products/:id/sections
import { Heading } from "@medusajs/ui";
import { useParams } from "react-router-dom";

import { RouteDrawer } from "@components/modals";
import { useProduct } from "@hooks/api/products";
import { ProductSectionsForm } from "./product-sections-form";

export const Component = () => {
  const { id } = useParams();
  const { product, isLoading, isError, error } = useProduct(id!);

  if (isError) {
    throw error;
  }

  return (
    <RouteDrawer>
      <RouteDrawer.Header>
        <RouteDrawer.Title asChild>
          <Heading>Edit product sections</Heading>
        </RouteDrawer.Title>
        <RouteDrawer.Description className="sr-only">
          Add, reorder, or edit custom storefront sections for this product.
        </RouteDrawer.Description>
      </RouteDrawer.Header>
      {!isLoading && product && <ProductSectionsForm product={product} />}
    </RouteDrawer>
  );
};
