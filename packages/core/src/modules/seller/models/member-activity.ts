import { model } from "@medusajs/framework/utils"

/**
 * What happened to a store's team: invites sent, resent or cancelled, access
 * changed, members removed, roles changed, ownership moved. One row per event,
 * shown on Settings › Users › Activity.
 */
const MemberActivity = model
  .define("MemberActivity", {
    id: model.id({ prefix: "memact" }).primaryKey(),
    seller_id: model.text(),
    /** The member who did it; null for system events. */
    actor_member_id: model.text().nullable(),
    /** Name or email of the actor when it happened. */
    actor_label: model.text().nullable(),
    /** e.g. invite_sent, access_changed, member_removed, role_created. */
    action: model.text(),
    /** Who or what it was about (an email, a role name). */
    subject_label: model.text().nullable(),
    details: model.json().nullable(),
  })
  .indexes([{ on: ["seller_id", "created_at"] }])

export default MemberActivity
