import { Children, ReactNode } from "react";
import { useParams } from "react-router-dom";

import { SingleColumnPage, TwoColumnPage } from "@components/layout/pages";

import { InventoryItemAttributeSection } from "./_components/inventory-item-attributes/attributes-section";
import { InventoryItemGeneralSection } from "./_components/inventory-item-general-section";
import { InventoryItemLocationLevelsSection } from "./_components/inventory-item-location-levels";
import { InventoryItemVariantsSection } from "./_components/inventory-item-variants/variants-section";
import { InventoryItemWorkspace } from "./_components/workspace/inventory-item-workspace";

const Root = ({ children }: { children?: ReactNode }) => {
  const { id } = useParams();
  if (Children.count(children) > 0) {
    return <>{children}</>;
  }
  return (
    <SingleColumnPage>
      <InventoryItemWorkspace id={id!} />
    </SingleColumnPage>
  );
};

export const InventoryDetailPage = Object.assign(Root, {
  Workspace: InventoryItemWorkspace,
  Main: TwoColumnPage.Main,
  Sidebar: TwoColumnPage.Sidebar,
  MainGeneralSection: InventoryItemGeneralSection,
  MainLocationLevelsSection: InventoryItemLocationLevelsSection,
  SidebarVariantsSection: InventoryItemVariantsSection,
  SidebarAttributeSection: InventoryItemAttributeSection,
});
