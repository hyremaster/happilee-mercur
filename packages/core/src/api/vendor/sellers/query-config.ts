export enum Entities {
  seller = "seller",
  seller_member = "seller_member",
}

export const listVendorSellersQueryConfig = {
  defaults: [
    "id",
    "seller.*",
    "rbac_role.*",
  ],
  defaultLimit: 50,
  isList: true,
}

export const retrieveVendorSellerQueryConfig = {
  defaults: [
    "id",
    "name",
    "handle",
    "email",
    "phone",
    "description",
    "logo",
    "banner",
    "website_url",
    "external_id",
    "currency_code",
    "status",
    "approved_at",
    "rejected_at",
    "is_premium",
    "closed_from",
    "closed_to",
    "closure_note",
    "*address",
    "*payment_details",
    "*professional_details",
    "metadata",
  ],
}

export const listVendorMembersQueryConfig = {
  defaults: [
    "id",
    "is_owner",
    "role_id",
    "location_access",
    "location_ids",
    "last_seen_at",
    "member.*",
    "rbac_role.*",
    "created_at"
  ],
  defaultLimit: 50,
  isList: true,
}

export const retrieveVendorMemberQueryConfig = {
  defaults: [
    "id",
    "is_owner",
    "role_id",
    "location_access",
    "location_ids",
    "member.*",
    "rbac_role.*",
    "created_at"
  ],
}

export const listVendorMemberInvitesQueryConfig = {
  defaults: [
    "id",
    "email",
    "accepted",
    "role_id",
    "location_access",
    "location_ids",
    "expires_at",
    "created_at",
  ],
  defaultLimit: 50,
  isList: true,
}
