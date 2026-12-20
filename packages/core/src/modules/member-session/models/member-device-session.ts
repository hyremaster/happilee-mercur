import { model } from "@medusajs/framework/utils"

/**
 * One signed-in device of a store member (the vendor mobile app). The refresh
 * token is never stored, only its SHA-256 hash; the previous hash is kept to
 * spot a refresh token used twice (theft), which revokes the session.
 */
const MemberDeviceSession = model
  .define("MemberDeviceSession", {
    id: model.id({ prefix: "mdsess" }).primaryKey(),
    member_id: model.text(),
    auth_identity_id: model.text(),
    device_name: model.text().nullable(),
    platform: model.text().nullable(),
    app_version: model.text().nullable(),
    refresh_token_hash: model.text(),
    previous_refresh_token_hash: model.text().nullable(),
    last_used_at: model.dateTime(),
    /** Sliding: pushed forward on every refresh. */
    expires_at: model.dateTime(),
    /** Hard limit, never moved. */
    absolute_expires_at: model.dateTime(),
    /** Firebase Cloud Messaging token of the device, for push notifications. */
    push_token: model.text().nullable(),
    push_token_updated_at: model.dateTime().nullable(),
    revoked_at: model.dateTime().nullable(),
    revoked_reason: model.text().nullable(),
  })
  .indexes([
    { on: ["member_id"], where: "deleted_at IS NULL" },
    { on: ["auth_identity_id"], where: "deleted_at IS NULL" },
  ])

export default MemberDeviceSession
