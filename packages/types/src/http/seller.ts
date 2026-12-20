import { DeleteResponse, PaginatedResponse } from "@medusajs/types"
import { StoreFeatureMap } from "../marketplace/features"
import {
  MemberInviteDTO,
  SellerDTO,
  SellerMemberDTO,
  SellerMemberLocationAccess,
} from "../seller"

/** What the signed-in member may do in the selected store. */
export interface VendorMemberAccess {
  is_owner: boolean
  role_id: string | null
  /** Effective permission keys (`resource:operation`), store features applied. */
  permissions: string[]
  location_access: SellerMemberLocationAccess
  /** Branch (stock location) ids when location_access is "selected". */
  location_ids: string[]
  features: StoreFeatureMap
}

export interface VendorSellerResponse {
  /**
   * The seller's details.
   */
  seller: SellerDTO
}

export type VendorSellerListResponse = PaginatedResponse<{
  /**
   * The list of sellers.
   */
  sellers: SellerDTO[]
}>

export interface VendorSellerMemberResponse {
  /**
   * The seller member's details.
   */
  seller_member: SellerMemberDTO
  /**
   * The member's access in the store (GET /vendor/members/me only).
   */
  access?: VendorMemberAccess
}

export type VendorSellerMemberListResponse = PaginatedResponse<{
  /**
   * The list of seller members.
   */
  seller_members: SellerMemberDTO[]
}>

export type VendorMemberInviteListResponse = PaginatedResponse<{
  /**
   * The list of member invites.
   */
  member_invites: MemberInviteDTO[]
}>

export type VendorSellerDeleteResponse = DeleteResponse<"seller">

export interface StoreSellerResponse {
  /**
   * The seller's details.
   */
  seller: SellerDTO
}

export type StoreSellerListResponse = PaginatedResponse<{
  /**
   * The list of sellers.
   */
  sellers: SellerDTO[]
}>

export interface AdminSellerResponse {
  seller: SellerDTO
}

export type AdminSellerListResponse = PaginatedResponse<{
  sellers: SellerDTO[]
}>
