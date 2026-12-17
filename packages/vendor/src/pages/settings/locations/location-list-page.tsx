import { Children, ReactNode } from "react";

import { SingleColumnPage } from "@components/layout/pages";

import { BranchesOverview } from "./_components/branches-overview";

const Root = ({ children }: { children?: ReactNode }) => (
  <>
    {Children.count(children) > 0 ? (
      children
    ) : (
      <SingleColumnPage hasOutlet>
        <BranchesOverview />
      </SingleColumnPage>
    )}
  </>
);

export const LocationListPage = Object.assign(Root, {
  Overview: BranchesOverview,
});
