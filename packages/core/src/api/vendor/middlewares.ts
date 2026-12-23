import {
  MiddlewareRoute,
  authenticate,
} from "@medusajs/framework"

import { vendorCampaignsMiddlewares } from "./campaigns/middlewares"
import { vendorCollectionsMiddlewares } from "./collections/middlewares"
import { vendorMembersMiddlewares } from "./members/middlewares"
import { vendorCurrenciesMiddlewares } from "./currencies/middlewares"
import { vendorCustomersMiddlewares } from "./customers/middlewares"
import { vendorDeliverySlotsMiddlewares } from "./delivery-slots/middlewares"
import { vendorFulfillmentProvidersMiddlewares } from "./fulfillment-providers/middlewares"
import { vendorFulfillmentSetsMiddlewares } from "./fulfillment-sets/middlewares"
import { vendorIntegrationsMiddlewares } from "./integrations/middlewares"
import { vendorRefillRemindersMiddlewares } from "./refill-reminders/middlewares"
import { vendorInventoryItemsMiddlewares } from "./inventory-items/middlewares"
import { vendorOrdersMiddlewares } from "./orders/middlewares"
import { vendorPaymentsMiddlewares } from "./payments/middlewares"
import { vendorPayoutsMiddlewares } from "./payouts/middlewares"
import { vendorPayoutAccountsMiddlewares } from "./payout-accounts/middlewares"
import { vendorPriceListsMiddlewares } from "./price-lists/middlewares"
import { vendorPricePreferencesMiddlewares } from "./price-preferences/middlewares"
import { vendorProductCategoriesMiddlewares } from "./product-categories/middlewares"
import { vendorProductsMiddlewares } from "./products/middlewares"
import { vendorProductVariantsMiddlewares } from "./product-variants/middlewares"
import { vendorProductTypesMiddlewares } from "./product-types/middlewares"
import { vendorPromotionsMiddlewares } from "./promotions/middlewares"
import { vendorRegionsMiddlewares } from "./regions/middlewares"
import { vendorRefundReasonsMiddlewares } from "./refund-reasons/middlewares"
import { vendorReturnReasonsMiddlewares } from "./return-reasons/middlewares"
import { vendorReturnsMiddlewares } from "./returns/middlewares"
import { vendorSalesChannelsMiddlewares } from "./sales-channels/middlewares"
import { vendorSellersMiddlewares } from "./sellers/middlewares"
import { vendorShippingOptionsMiddlewares } from "./shipping-options/middlewares"
import { vendorShippingOptionTypesMiddlewares } from "./shipping-option-types/middlewares"
import { vendorShippingProfilesMiddlewares } from "./shipping-profiles/middlewares"
import { vendorStockLocationsMiddlewares } from "./stock-locations/middlewares"
import { vendorStoresMiddlewares } from "./stores/middlewares"
import { vendorStoreOnboardingMiddlewares } from "./store-onboarding/middlewares"
import { vendorStorefrontTemplatesMiddlewares } from "./storefront-templates/middlewares"
import { vendorSubscriptionMiddlewares } from "./subscription/middlewares"
import { vendorUploadsMiddlewares } from "./uploads/middlewares"
import { ensureSellerMiddleware, memberSessionGuard, scanUnauthenticatedRoutes, unlessBaseUrl, vendorAccessMiddleware, vendorCorsMiddleware } from "../utils"
import { vendorMobileSessionsMiddlewares } from "./mobile/sessions/middlewares"
import { vendorMobileNotificationSettingsMiddlewares } from "./mobile/notification-settings/middlewares"
import { vendorMobileProductLookupMiddlewares } from "./mobile/product-lookup/middlewares"
import { vendorMobileOrderSummaryMiddlewares } from "./mobile/order-summary/middlewares"
import { vendorProductTagsMiddlewares } from "./product-tags/middlewares"
import { vendorAttributesMiddlewares } from "./attributes/middlewares"
import { vendorInventoryOverviewMiddlewares } from "./inventory-overview/middlewares"
import { vendorProductOverviewMiddlewares } from "./product-overview/middlewares"
import { vendorBrandsMiddlewares } from "./brands/middlewares"
import { vendorNavigationMiddlewares } from "./navigation/middlewares"
import { vendorPagesMiddlewares } from "./pages/middlewares"
import { vendorSalesMiddlewares } from "./sales/middlewares"
import { vendorSearchMiddlewares } from "./search/middlewares"
import { vendorRolesMiddlewares } from "./roles/middlewares"

const unauthenticatedRoutes = [
  /^\/vendor\/sellers$/,
  /^\/vendor\/sellers\/select$/,
  /^\/vendor\/feature-flags$/,
  /^\/vendor\/stores$/,
  // Store-onboarding handles its own auth + ownership checks (a vendor creates
  // new stores/sellers, so the global ensureSeller header guard does not apply).
  /^\/vendor\/store-onboarding/,
  /^\/vendor\/storefront-templates$/,
  /^\/vendor\/members\/invites\/accept$/,
  // Device sessions of the mobile app: their own auth, no selected store.
  /^\/vendor\/mobile\/sessions/,
  // Read before signing in: sign-in options and app settings.
  /^\/vendor\/auth\/methods$/,
  /^\/vendor\/mobile\/config$/,
  ...scanUnauthenticatedRoutes(process.cwd()),
]

export const vendorMiddlewares: MiddlewareRoute[] = [
  {
    matcher: "/vendor/sellers",
    method: ["POST", "GET"],
    middlewares: [
      authenticate("member", ["session", "bearer"], {
        allowUnregistered: true,
      }),
    ],
  },
  {
    matcher: "/vendor/sellers/select",
    method: ["POST"],
    middlewares: [
      authenticate("member", ["session", "bearer"], {
        allowUnregistered: false,
      }),
    ],
  },
  {
    // Base: list/create stores. allowUnregistered so a first-time vendor (no
    // member yet) can create their first store, mirroring /vendor/sellers.
    matcher: "/vendor/store-onboarding",
    method: ["POST", "GET"],
    middlewares: [
      authenticate("member", ["session", "bearer"], {
        allowUnregistered: true,
      }),
    ],
  },
  {
    // Detail/update/delete + nested locations + drafts. allowUnregistered so a
    // first-time vendor (no Member yet) can use the draft/onboarding endpoints;
    // store/location handlers still verify ownership via seller_member.
    matcher: "/vendor/store-onboarding/*",
    method: ["GET", "POST", "DELETE"],
    middlewares: [
      authenticate("member", ["session", "bearer"], {
        allowUnregistered: true,
      }),
      // Store settings here (/:id/...) name their store in the path; check the
      // member's role once they are authenticated.
      vendorAccessMiddleware,
    ],
  },
  {
    matcher: "/vendor/*",
    middlewares: [
      vendorCorsMiddleware,
      unlessBaseUrl(
        unauthenticatedRoutes,
        authenticate("member", ["session", "bearer"], {
          allowUnregistered: false,
        })
      ),
      unlessBaseUrl(unauthenticatedRoutes, memberSessionGuard),
      unlessBaseUrl(
        unauthenticatedRoutes,
        ensureSellerMiddleware
      ),
      // Role and store-feature check for every vendor route, including the
      // public ones (its table marks them) and store-onboarding/:id store
      // settings, which skip ensureSeller above.
      unlessBaseUrl(
        scanUnauthenticatedRoutes(process.cwd()),
        vendorAccessMiddleware
      ),
    ],
  },
  ...vendorMembersMiddlewares,
  ...vendorRolesMiddlewares,
  ...vendorMobileSessionsMiddlewares,
  ...vendorMobileNotificationSettingsMiddlewares,
  ...vendorMobileProductLookupMiddlewares,
  ...vendorMobileOrderSummaryMiddlewares,
  ...vendorCampaignsMiddlewares,
  ...vendorCollectionsMiddlewares,
  ...vendorCurrenciesMiddlewares,
  ...vendorCustomersMiddlewares,
  ...vendorDeliverySlotsMiddlewares,
  ...vendorFulfillmentProvidersMiddlewares,
  ...vendorFulfillmentSetsMiddlewares,
  ...vendorIntegrationsMiddlewares,
  ...vendorRefillRemindersMiddlewares,
  ...vendorInventoryItemsMiddlewares,
  ...vendorOrdersMiddlewares,
  ...vendorPaymentsMiddlewares,
  ...vendorPayoutsMiddlewares,
  ...vendorPayoutAccountsMiddlewares,
  ...vendorPriceListsMiddlewares,
  ...vendorPricePreferencesMiddlewares,
  ...vendorProductCategoriesMiddlewares,
  ...vendorProductsMiddlewares,
  ...vendorProductVariantsMiddlewares,
  ...vendorProductTypesMiddlewares,
  ...vendorPromotionsMiddlewares,
  ...vendorRegionsMiddlewares,
  ...vendorRefundReasonsMiddlewares,
  ...vendorReturnReasonsMiddlewares,
  ...vendorReturnsMiddlewares,
  ...vendorSalesChannelsMiddlewares,
  ...vendorSellersMiddlewares,
  ...vendorShippingOptionsMiddlewares,
  ...vendorShippingOptionTypesMiddlewares,
  ...vendorShippingProfilesMiddlewares,
  ...vendorStockLocationsMiddlewares,
  ...vendorStoresMiddlewares,
  ...vendorStoreOnboardingMiddlewares,
  ...vendorStorefrontTemplatesMiddlewares,
  ...vendorUploadsMiddlewares,
  ...vendorProductTagsMiddlewares,
  ...vendorSubscriptionMiddlewares,
  ...vendorAttributesMiddlewares,
  ...vendorInventoryOverviewMiddlewares,
  ...vendorProductOverviewMiddlewares,
  ...vendorBrandsMiddlewares,
  ...vendorNavigationMiddlewares,
  ...vendorPagesMiddlewares,
  ...vendorSearchMiddlewares,
  ...vendorSalesMiddlewares,
]
