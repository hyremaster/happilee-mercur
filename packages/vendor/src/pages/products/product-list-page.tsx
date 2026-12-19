import { Children, ReactNode } from "react";

import { SingleColumnPage } from "@components/layout/pages";

import { ProductsWorkspace } from "./_components/workspace/products-workspace";

import {
  ProductListTable,
  ProductListDataTable,
  ProductListHeader,
  ProductListActions,
  ProductListTitle,
  ProductListCreateButton,
} from "./_components/product-list-table";

const Root = ({ children }: { children?: ReactNode }) => {
  return (
    <SingleColumnPage>
      {Children.count(children) > 0 ? children : <ProductsWorkspace />}
    </SingleColumnPage>
  );
};

export const ProductListPage = Object.assign(Root, {
  Table: ProductListTable,
  Header: ProductListHeader,
  HeaderTitle: ProductListTitle,
  HeaderActions: ProductListActions,
  HeaderCreateButton: ProductListCreateButton,
  DataTable: ProductListDataTable,
  Workspace: ProductsWorkspace,
});
