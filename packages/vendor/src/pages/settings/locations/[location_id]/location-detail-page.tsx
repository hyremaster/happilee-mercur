import { Children, ReactNode } from "react";
import { useParams } from "react-router-dom";

import { SingleColumnPage } from "@components/layout/pages";

import { BranchDetail } from "./_components/branch-detail";

const Root = ({ children }: { children?: ReactNode }) => {
  const { location_id } = useParams();
  return (
    <>
      {Children.count(children) > 0 ? (
        children
      ) : (
        <SingleColumnPage hasOutlet>
          <BranchDetail locationId={location_id!} />
        </SingleColumnPage>
      )}
    </>
  );
};

export const LocationDetailPage = Object.assign(Root, {
  Detail: BranchDetail,
});
