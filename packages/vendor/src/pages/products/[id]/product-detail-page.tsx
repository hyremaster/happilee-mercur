import { Children, ReactNode } from "react";
import { useParams, useSearchParams } from "react-router-dom";

import { StoreFeatureKey } from "@mercurjs/types";

import { TwoColumnPageSkeleton } from "@components/common/skeleton";
import { TwoColumnPage } from "@components/layout/pages";
import { useProduct } from "@hooks/api";
import { useStoreFeatures } from "@hooks/api/store-features";

import { ProductDetailProvider, useProductDetailContext } from "./context";

import { ProductGeneralSection } from "./_components/product-general-section";
import { ProductContentSections } from "./_components/product-content-sections";
import { ProductMediaSection } from "./_components/product-media-section";
import { ProductOptionSection } from "./_components/product-option-section";
import { ProductOrganizationSection } from "./_components/product-organization-section";
import { ProductVariantSection } from "./_components/product-variant-section";
import { ProductPricingSection } from "./_components/product-pricing-section";
import { ProductAttributeSection } from "./_components/product-attribute-section";
import { ProductAdditionalAttributesSection } from "./_components/product-additional-attribute-section";
import { ProductShippingProfileSection } from "./_components/product-shipping-profile-section";
import { ProductSalesChannelSection } from "./_components/product-sales-channel-section";
import { ProductSaleRulesSection } from "./_components/product-sale-rules-section";
import { ProductWorkspace } from "./_components/product-workspace/product-workspace";

const Root = ({ children }: { children?: ReactNode }) => {
  const { id } = useParams();
  const { isEnabled } = useStoreFeatures();
  const { product, isLoading, isError, error } = useProduct(id!);
  const [params] = useSearchParams();
  const classic = params.get("layout") === "classic";

  if (isLoading || !product) {
    return <TwoColumnPageSkeleton mainSections={4} sidebarSections={3} />;
  }

  if (isError) {
    throw error;
  }

  return (
    <ProductDetailProvider product={product}>
      {Children.count(children) > 0 ? (
        children
      ) : !classic ? (
        <ProductWorkspace
          sections={{
            content: (
              <>
                <ProductGeneralSection />
                <ProductMediaSection />
                <ProductContentSections />
                <ProductOrganizationSection />
              </>
            ),
            price: (
              <>
                <ProductPricingSection />
                <ProductVariantSection />
              </>
            ),
            attributes: (
              <>
                <ProductAdditionalAttributesSection product={product} />
                <ProductAttributeSection />
              </>
            ),
            rules: isEnabled(StoreFeatureKey.PRODUCT_SALE_RULES) ? <ProductSaleRulesSection /> : null,
            more: (
              <>
                <ProductShippingProfileSection />
                <ProductSalesChannelSection />
              </>
            ),
          }}
        />
      ) : (
        <TwoColumnPage data={product}>
          <TwoColumnPage.Main>
            <ProductGeneralSection />
            <ProductContentSections />
            <ProductMediaSection />
            <ProductPricingSection />
            <ProductVariantSection />
          </TwoColumnPage.Main>
          <TwoColumnPage.Sidebar>
            <ProductShippingProfileSection />
            <ProductOrganizationSection />
            {isEnabled(StoreFeatureKey.PRODUCT_SALE_RULES) && (
              <ProductSaleRulesSection />
            )}
            <ProductAdditionalAttributesSection product={product} />
          </TwoColumnPage.Sidebar>
        </TwoColumnPage>
      )}
    </ProductDetailProvider>
  );
};

export const ProductDetailPage = Object.assign(Root, {
  Main: TwoColumnPage.Main,
  Sidebar: TwoColumnPage.Sidebar,
  MainGeneralSection: ProductGeneralSection,
  MainContentSections: ProductContentSections,
  MainMediaSection: ProductMediaSection,
  MainOptionSection: ProductOptionSection,
  MainVariantSection: ProductVariantSection,
  MainPricingSection: ProductPricingSection,
  MainAttributeSection: ProductAttributeSection,
  MainAdditionalAttributeSection: ProductAdditionalAttributesSection,
  SidebarShippingProfileSection: ProductShippingProfileSection,
  SidebarOrganizationSection: ProductOrganizationSection,
  SidebarSalesChannelSection: ProductSalesChannelSection,
  SidebarSaleRulesSection: ProductSaleRulesSection,
  useContext: useProductDetailContext,
});
