import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { IAuthModuleService, MedusaContainer } from "@medusajs/framework/types"
import { MercurModules } from "@mercurjs/types"

import MemberSessionModuleService from "../../modules/member-session/service"
import {
  addDays,
  memberSessionConfig,
  sameHash,
} from "../../modules/member-session/utils/tokens"

const sessions = (container: MedusaContainer) =>
  container.resolve<MemberSessionModuleService>(MercurModules.MEMBER_SESSION)

// ---------------------------------------------------------------------------
// Create

export type CreateMemberDeviceSessionInput = {
  id: string
  member_id: string
  auth_identity_id: string
  refresh_token_hash: string
  device_name?: string | null
  platform?: string | null
  app_version?: string | null
}

const createMemberDeviceSessionStep = createStep(
  "create-member-device-session",
  async (input: CreateMemberDeviceSessionInput, { container }) => {
    const config = memberSessionConfig()
    const now = new Date()
    const absolute = addDays(now, config.maxSessionDays)
    const sliding = addDays(now, config.refreshTokenTtlDays)
    const created = await sessions(container).createMemberDeviceSessions({
      id: input.id,
      member_id: input.member_id,
      auth_identity_id: input.auth_identity_id,
      refresh_token_hash: input.refresh_token_hash,
      device_name: input.device_name?.slice(0, 100) ?? null,
      platform: input.platform?.slice(0, 20) ?? null,
      app_version: input.app_version?.slice(0, 40) ?? null,
      last_used_at: now,
      expires_at: sliding < absolute ? sliding : absolute,
      absolute_expires_at: absolute,
    })
    return new StepResponse(created, created.id)
  },
  async (id: string | undefined, { container }) => {
    if (id) {
      await sessions(container).deleteMemberDeviceSessions([id])
    }
  }
)

export const createMemberDeviceSessionWorkflow = createWorkflow(
  "create-member-device-session",
  function (input: CreateMemberDeviceSessionInput) {
    return new WorkflowResponse(createMemberDeviceSessionStep(input))
  }
)

// ---------------------------------------------------------------------------
// Refresh (rotate)

export type RefreshMemberDeviceSessionInput = {
  session_id: string
  presented_hash: string
  next_hash: string
}

export type RefreshMemberDeviceSessionResult =
  | { status: "ok"; session_id: string; member_id: string; auth_identity_id: string; expires_at: Date }
  | { status: "refused"; reason: string }

type SessionSnapshot = {
  id: string
  refresh_token_hash: string
  previous_refresh_token_hash: string | null
  last_used_at: Date
  expires_at: Date
  revoked_at: Date | null
  revoked_reason: string | null
}

/** Whether the member may still use the app: active and in at least one store. */
const memberStillAllowed = async (container: MedusaContainer, memberId: string) => {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data } = await query.graph({
    entity: "member",
    fields: ["id", "is_active", "sellers.id"],
    filters: { id: memberId },
  })
  const member = data[0] as { is_active?: boolean; sellers?: { id: string }[] } | undefined
  return !!member && member.is_active !== false && (member.sellers?.length ?? 0) > 0
}

/** True when the member's password was changed after the session started. */
const passwordChangedSince = async (
  container: MedusaContainer,
  authIdentityId: string,
  since: Date
) => {
  const auth = container.resolve<IAuthModuleService>(Modules.AUTH)
  const identities = (await auth.listProviderIdentities({
    auth_identity_id: authIdentityId,
    provider: "emailpass",
  })) as { updated_at?: Date | string | null }[]
  return identities.some(
    (identity) =>
      !!identity.updated_at && new Date(identity.updated_at).getTime() > since.getTime() + 1000
  )
}

const rotateMemberDeviceSessionStep = createStep(
  "rotate-member-device-session",
  async (input: RefreshMemberDeviceSessionInput, { container }) => {
    const service = sessions(container)
    const [session] = await service.listMemberDeviceSessions({ id: input.session_id })
    const now = new Date()
    const refuse = (reason: string) =>
      new StepResponse<RefreshMemberDeviceSessionResult, SessionSnapshot | null>(
        { status: "refused", reason },
        null
      )

    if (!session || session.revoked_at) {
      return refuse("session_ended")
    }

    const revoke = async (reason: string) => {
      await service.updateMemberDeviceSessions({ id: session.id, revoked_at: now, revoked_reason: reason })
      return refuse(reason)
    }

    if (sameHash(session.previous_refresh_token_hash, input.presented_hash)) {
      // An already-used refresh token came back: someone else has a copy.
      return revoke("refresh_token_reused")
    }
    if (!sameHash(session.refresh_token_hash, input.presented_hash)) {
      return refuse("invalid_token")
    }
    if (new Date(session.expires_at) <= now || new Date(session.absolute_expires_at) <= now) {
      return revoke("expired")
    }
    if (!(await memberStillAllowed(container, session.member_id))) {
      return revoke("member_removed")
    }
    if (await passwordChangedSince(container, session.auth_identity_id, new Date(session.created_at))) {
      return revoke("password_changed")
    }

    const config = memberSessionConfig()
    const sliding = addDays(now, config.refreshTokenTtlDays)
    const absolute = new Date(session.absolute_expires_at)
    const expiresAt = sliding < absolute ? sliding : absolute
    const before: SessionSnapshot = {
      id: session.id,
      refresh_token_hash: session.refresh_token_hash,
      previous_refresh_token_hash: session.previous_refresh_token_hash ?? null,
      last_used_at: session.last_used_at,
      expires_at: session.expires_at,
      revoked_at: null,
      revoked_reason: null,
    }
    await service.updateMemberDeviceSessions({
      id: session.id,
      refresh_token_hash: input.next_hash,
      previous_refresh_token_hash: session.refresh_token_hash,
      last_used_at: now,
      expires_at: expiresAt,
    })
    return new StepResponse<RefreshMemberDeviceSessionResult, SessionSnapshot | null>(
      {
        status: "ok",
        session_id: session.id,
        member_id: session.member_id,
        auth_identity_id: session.auth_identity_id,
        expires_at: expiresAt,
      },
      before
    )
  },
  async (before: SessionSnapshot | null | undefined, { container }) => {
    if (before) {
      await sessions(container).updateMemberDeviceSessions(before)
    }
  }
)

export const refreshMemberDeviceSessionWorkflow = createWorkflow(
  "refresh-member-device-session",
  function (input: RefreshMemberDeviceSessionInput) {
    return new WorkflowResponse(rotateMemberDeviceSessionStep(input))
  }
)

// ---------------------------------------------------------------------------
// Revoke

export type RevokeMemberDeviceSessionsInput = {
  member_id: string
  /** Revoke these (must belong to the member); omit to revoke all of the member's. */
  session_ids?: string[]
  reason: string
}

const revokeMemberDeviceSessionsStep = createStep(
  "revoke-member-device-sessions",
  async (input: RevokeMemberDeviceSessionsInput, { container }) => {
    const service = sessions(container)
    const filters: Record<string, unknown> = { member_id: input.member_id, revoked_at: null }
    if (input.session_ids) {
      filters.id = input.session_ids
    }
    const active = await service.listMemberDeviceSessions(filters)
    if (active.length) {
      const now = new Date()
      await service.updateMemberDeviceSessions(
        active.map((session) => ({ id: session.id, revoked_at: now, revoked_reason: input.reason }))
      )
    }
    return new StepResponse(
      active.map((session) => session.id),
      active.map((session) => session.id)
    )
  },
  async (ids: string[] | undefined, { container }) => {
    if (ids?.length) {
      await sessions(container).updateMemberDeviceSessions(
        ids.map((id) => ({ id, revoked_at: null, revoked_reason: null }))
      )
    }
  }
)

export const revokeMemberDeviceSessionsWorkflow = createWorkflow(
  "revoke-member-device-sessions",
  function (input: RevokeMemberDeviceSessionsInput) {
    return new WorkflowResponse(revokeMemberDeviceSessionsStep(input))
  }
)

// ---------------------------------------------------------------------------
// Push token and notification settings

export type SetMemberPushTokenInput = { session_id: string; push_token: string | null }

const setMemberPushTokenStep = createStep(
  "set-member-push-token",
  async (input: SetMemberPushTokenInput, { container }) => {
    const service = sessions(container)
    const now = new Date()
    const [current] = await service.listMemberDeviceSessions({ id: input.session_id })
    const previous = current?.push_token ?? null
    // One phone, one session: drop the token from any older session of the device.
    const holders = input.push_token
      ? (await service.listMemberDeviceSessions({ push_token: input.push_token })).filter(
          (row) => row.id !== input.session_id
        )
      : []
    await service.updateMemberDeviceSessions([
      { id: input.session_id, push_token: input.push_token, push_token_updated_at: now },
      ...holders.map((row) => ({ id: row.id, push_token: null, push_token_updated_at: now })),
    ])
    return new StepResponse(input.session_id, {
      session_id: input.session_id,
      previous,
      holders: holders.map((row) => row.id),
      token: input.push_token,
    })
  },
  async (
    undo: { session_id: string; previous: string | null; holders: string[]; token: string | null } | undefined,
    { container }
  ) => {
    if (!undo) {
      return
    }
    await sessions(container).updateMemberDeviceSessions([
      { id: undo.session_id, push_token: undo.previous },
      ...undo.holders.map((id) => ({ id, push_token: undo.token })),
    ])
  }
)

export const setMemberPushTokenWorkflow = createWorkflow(
  "set-member-push-token",
  function (input: SetMemberPushTokenInput) {
    return new WorkflowResponse(setMemberPushTokenStep(input))
  }
)

export type UpsertMemberNotificationSettingInput = {
  member_id: string
  seller_id: string
  new_orders?: boolean
  order_updates?: boolean
  quiet_hours_start?: string | null
  quiet_hours_end?: string | null
  timezone?: string
}

const upsertMemberNotificationSettingStep = createStep(
  "upsert-member-notification-setting",
  async (input: UpsertMemberNotificationSettingInput, { container }) => {
    const service = sessions(container)
    const [existing] = await service.listMemberNotificationSettings({
      member_id: input.member_id,
      seller_id: input.seller_id,
    })
    const { member_id, seller_id, ...changes } = input
    const defined = Object.fromEntries(
      Object.entries(changes).filter(([, value]) => value !== undefined)
    )
    if (existing) {
      const updated = await service.updateMemberNotificationSettings({ id: existing.id, ...defined })
      return new StepResponse(updated, { id: existing.id, before: existing, created: false })
    }
    const created = await service.createMemberNotificationSettings({ member_id, seller_id, ...defined })
    return new StepResponse(created, { id: created.id, before: null, created: true })
  },
  async (
    undo: { id: string; before: Record<string, unknown> | null; created: boolean } | undefined,
    { container }
  ) => {
    if (!undo) {
      return
    }
    const service = sessions(container)
    if (undo.created) {
      await service.deleteMemberNotificationSettings([undo.id])
    } else if (undo.before) {
      const { id, new_orders, order_updates, quiet_hours_start, quiet_hours_end, timezone } =
        undo.before as Record<string, never>
      await service.updateMemberNotificationSettings({
        id,
        new_orders,
        order_updates,
        quiet_hours_start,
        quiet_hours_end,
        timezone,
      })
    }
  }
)

export const upsertMemberNotificationSettingWorkflow = createWorkflow(
  "upsert-member-notification-setting",
  function (input: UpsertMemberNotificationSettingInput) {
    return new WorkflowResponse(upsertMemberNotificationSettingStep(input))
  }
)

export * from "./push"
export * from "./password-reset"
