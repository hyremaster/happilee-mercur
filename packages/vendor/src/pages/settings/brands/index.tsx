// Route: /settings/brands
import { SingleColumnPage } from "@components/layout/pages";

import { BrandsSection } from "./_components/brands-section";

const BrandsPage = () => {
  return (
    <SingleColumnPage showMetadata={false} showJSON={false}>
      <BrandsSection />
    </SingleColumnPage>
  );
};

export const Component = BrandsPage;
