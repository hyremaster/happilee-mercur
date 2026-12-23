import { Children, ReactNode } from "react";

import { SingleColumnPage } from "@components/layout/pages";

import {
  InventoryListTable,
  InventoryListDataTable,
  InventoryListHeader,
  InventoryListCreateButton,
} from "./_components";
import { InventoryWorkspace } from "./_components/workspace/inventory-workspace";

const Root = ({ children }: { children?: ReactNode }) => {
  return (
    <SingleColumnPage>
      {Children.count(children) > 0 ? children : <InventoryWorkspace />}
    </SingleColumnPage>
  );
};

export const InventoryListPage = Object.assign(Root, {
  Table: InventoryListTable,
  Header: InventoryListHeader,
  HeaderCreateButton: InventoryListCreateButton,
  DataTable: InventoryListDataTable,
  Workspace: InventoryWorkspace,
});
