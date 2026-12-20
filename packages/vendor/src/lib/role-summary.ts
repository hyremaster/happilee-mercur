import { VendorPermissionArea, vendorPermissionKey } from "@mercurjs/types";

import { isRouteAllowed } from "./route-permissions";

/** How much of one area a role allows, in plain levels. */
export type AreaLevel = "none" | "view" | "edit" | "full" | "custom";

const EDIT_OPERATIONS = ["read", "create", "update"];

/** Every permission key of an area: standard actions, then its extras. */
export const areaKeys = (area: VendorPermissionArea): string[] => [
  ...area.operations.map((op) => vendorPermissionKey(area.resource, op)),
  ...(area.extras ?? []).map((extra) => vendorPermissionKey(area.resource, extra.operation)),
];

/** The keys a plain level gives in an area. */
export const keysForLevel = (area: VendorPermissionArea, level: AreaLevel): string[] => {
  switch (level) {
    case "none":
    case "custom":
      return [];
    case "view":
      return area.operations.includes("read") ? [vendorPermissionKey(area.resource, "read")] : [];
    case "edit":
      return area.operations
        .filter((op) => EDIT_OPERATIONS.includes(op))
        .map((op) => vendorPermissionKey(area.resource, op));
    case "full":
      return areaKeys(area);
  }
};

const sameKeys = (a: string[], b: Set<string>) => a.length === b.size && a.every((key) => b.has(key));

/** The plain level matching what a role has in an area, or "custom". */
export const areaLevel = (area: VendorPermissionArea, perms: Set<string>): AreaLevel => {
  const have = new Set(areaKeys(area).filter((key) => perms.has(key)));
  if (!have.size) return "none";
  if (sameKeys(areaKeys(area), have)) return "full";
  if (sameKeys(keysForLevel(area, "view"), have)) return "view";
  if (sameKeys(keysForLevel(area, "edit"), have)) return "edit";
  return "custom";
};

export type AccessSummary = {
  /** Areas with some access, strongest first. */
  areas: { label: string; level: AreaLevel }[];
  /** Sensitive or special actions allowed (refund, cancel, …), by label. */
  actions: string[];
  /** Areas with no access. */
  none: string[];
  everything: boolean;
};

const LEVEL_ORDER: AreaLevel[] = ["full", "edit", "custom", "view"];

/** What a set of permissions allows, area by area, for "Can do" lists. */
export const summarizeAccess = (
  areas: VendorPermissionArea[],
  permissions: string[],
  isOwner = false
): AccessSummary => {
  const perms = new Set(permissions);
  const withLevel = areas.map((area) => ({
    area,
    level: isOwner ? ("full" as AreaLevel) : areaLevel(area, perms),
  }));
  const some = withLevel
    .filter((entry) => entry.level !== "none")
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
  const actions = withLevel
    .filter((entry) => entry.level !== "full")
    .flatMap(({ area }) =>
      (area.extras ?? [])
        .filter((extra) => perms.has(vendorPermissionKey(area.resource, extra.operation)))
        .map((extra) => `${extra.label} (${area.label.toLowerCase()})`)
    );
  return {
    areas: some.map(({ area, level }) => ({ label: area.label, level })),
    actions,
    none: withLevel.filter((entry) => entry.level === "none").map(({ area }) => area.label),
    everything: some.length === areas.length && some.every((entry) => entry.level === "full"),
  };
};

/** Main menu entries and the page each opens, for "What they'll see". */
export const MENU_PREVIEW: { labelKey: string; to: string }[] = [
  { labelKey: "orders.domain", to: "/orders" },
  { labelKey: "products.domain", to: "/products" },
  { labelKey: "categories.domain", to: "/categories" },
  { labelKey: "inventory.domain", to: "/inventory" },
  { labelKey: "customers.domain", to: "/customers" },
  { labelKey: "promotions.domain", to: "/promotions" },
  { labelKey: "priceLists.domain", to: "/price-lists" },
  { labelKey: "users.domain", to: "/settings/users" },
  { labelKey: "team.menu.storeSettings", to: "/settings/store" },
  { labelKey: "team.menu.locations", to: "/settings/locations" },
];

/** Which menu entries a role would see. */
export const menuPreview = (permissions: string[], isOwner = false) =>
  MENU_PREVIEW.map((item) => ({
    ...item,
    visible: isOwner || isRouteAllowed(item.to, { permissions }),
  }));
