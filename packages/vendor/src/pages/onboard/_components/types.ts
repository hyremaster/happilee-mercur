/** Wizard screens 1–4 match API `onboarding_step` / save step; 5 = success. */
export type WizardStep = 1 | 2 | 3 | 4 | 5;

export type BusinessDetails = {
  industry: string;
  storeName: string;
  businessLegalName: string;
  email: string;
  phone: string;
  address: string;
  country: string;
  state: string;
  city: string;
  pinCode: string;
  taxNumber: string;
};

export type OrderStatusConfig = {
  id: string;
  label: string;
  required: boolean;
  color: string;
  displayName: string;
  active: boolean;
};

export type CommerceType = "local-delivery" | "ecommerce-shipping" | "";

export type CommerceConfig = {
  commerceType: CommerceType;
  localFulfillment: string[];
  ecomFulfillment: string[];
  deliveryArea: string;
  deliveryAreaName: string;
  orderStatuses: OrderStatusConfig[];
};

export type DeliveryAreaType = "radius" | "polygon" | "pincodes" | "all";

export type GeoJsonPolygon = {
  type: "Polygon";
  coordinates: number[][][];
};

export type LocationDeliveryArea = {
  id?: string;
  area_name: string;
  area_type: DeliveryAreaType;
  is_active?: boolean;
  center_lat?: number | null;
  center_lng?: number | null;
  radius_km?: number | null;
  polygon?: GeoJsonPolygon | null;
  postal_codes?: string[] | null;
};

export type FulfillmentCentre = {
  id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  country: string;
  pinCode: string;
  active: boolean;
  lat?: number;
  lng?: number;
  commerceType: CommerceType;
  fulfillmentMethods: string[];
  deliveryAreas: LocationDeliveryArea[];
};

export type OnlinePaymentMethodCredentials = {
  methodName: string;
  gateway: string;
  keyId: string;
  keySecret: string;
};

export type OnlinePaymentMethod = {
  id: string;
  title: string;
  /** Display label for the gateway (e.g. "Razorpay"). */
  gateway: string;
  /** Primary gateway among the list — maps to API `is_active`. */
  isActive: boolean;
  credentials: OnlinePaymentMethodCredentials;
};

export type PaymentConfig = {
  methods: string[];
  onlinePaymentMethods: OnlinePaymentMethod[];
  codMin: string;
  codMax: string;
};

export type StorefrontConfig = {
  handle: string;
  template: string;
};

export type StoreSetupState = {
  currentStep: WizardStep;
  draftId: string | null;
  /** Set when editing an active (submitted) store. */
  storeId: string | null;
  /** Stock location ids loaded from the API — used to sync step 3 without touching other data. */
  initialLocationIds: string[];
  businessDetails: BusinessDetails;
  commerce: CommerceConfig;
  fulfillmentCentres: FulfillmentCentre[];
  payment: PaymentConfig;
  storefront: StorefrontConfig;
  isComplete: boolean;
};
