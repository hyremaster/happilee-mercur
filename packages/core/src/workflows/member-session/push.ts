import { MedusaContainer } from "@medusajs/framework/types"
import { ContainerRegistrationKeys } from "@medusajs/framework/utils"
import {
  createStep,
  createWorkflow,
  StepResponse,
  transform,
  WorkflowResponse,
} from "@medusajs/framework/workflows-sdk"
import { MercurModules } from "@mercurjs/types"

import { getPushProvider, PushMessage } from "../../modules/member-session/push"
import MemberSessionModuleService from "../../modules/member-session/service"
import {
  enabledPermissionKeys,
  resolveSellerFeatures,
  rolePermissionKeys,
} from "../../modules/seller/utils/seller-roles"

export type StorePushKind = "new_orders" | "order_updates"

export type NotifyStoreMembersInput = {
  seller_id: string
  /** The order's branch; null = only members with all branches get it. */
  location_id: string | null
  kind: StorePushKind
  /** Who caused it (doesn't need telling). */
  exclude_member_id?: string | null
  title: string
  body: string
  data: Record<string, string>
}

type Recipient = { session_id: string; token: string; silent: boolean }

const minutesOf = (value: string | null | undefined) => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value ?? "")
  if (!match) {
    return null
  }
  return Number(match[1]) * 60 + Number(match[2])
}

/** True when `now` (in the member's timezone) falls in their quiet hours. */
export const inQuietHours = (
  start: string | null | undefined,
  end: string | null | undefined,
  timezone: string,
  now = new Date()
) => {
  const from = minutesOf(start)
  const to = minutesOf(end)
  if (from === null || to === null || from === to) {
    return false
  }
  let parts: Intl.DateTimeFormatPart[]
  try {
    parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now)
  } catch {
    return false
  }
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0)
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0)
  const current = hour * 60 + minute
  return from < to ? current >= from && current < to : current >= from || current < to
}

/** Devices to notify: role sees orders, branch matches, kind switched on. */
export async function resolveStorePushRecipients(
  container: MedusaContainer,
  input: Pick<NotifyStoreMembersInput, "seller_id" | "location_id" | "kind" | "exclude_member_id">
): Promise<Recipient[]> {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const { data: memberships } = await query.graph({
    entity: "seller_member",
    fields: ["member_id", "role_id", "is_owner", "location_access", "location_ids"],
    filters: { seller_id: input.seller_id },
  })
  const enabled = new Set(enabledPermissionKeys(await resolveSellerFeatures(container, input.seller_id)))
  const roleSeesOrders = new Map<string, boolean>()

  const memberIds: string[] = []
  for (const row of memberships as {
    member_id: string
    role_id: string | null
    is_owner: boolean
    location_access?: string | null
    location_ids?: string[] | null
  }[]) {
    if (row.member_id === input.exclude_member_id) {
      continue
    }
    if (!row.is_owner) {
      if (!row.role_id) {
        continue
      }
      if (!roleSeesOrders.has(row.role_id)) {
        const keys = await rolePermissionKeys(container, row.role_id)
        roleSeesOrders.set(row.role_id, keys.includes("order:read") && enabled.has("order:read"))
      }
      if (!roleSeesOrders.get(row.role_id)) {
        continue
      }
      if (row.location_access === "selected") {
        if (!input.location_id || !(row.location_ids ?? []).includes(input.location_id)) {
          continue
        }
      }
    }
    memberIds.push(row.member_id)
  }
  if (!memberIds.length) {
    return []
  }

  const service = container.resolve<MemberSessionModuleService>(MercurModules.MEMBER_SESSION)
  const settings = await service.listMemberNotificationSettings({
    seller_id: input.seller_id,
    member_id: memberIds,
  })
  const settingOf = new Map(settings.map((s) => [s.member_id, s]))
  const sessions = await service.listMemberDeviceSessions({ member_id: memberIds, revoked_at: null })
  const now = new Date()

  const recipients: Recipient[] = []
  for (const session of sessions) {
    if (
      !session.push_token ||
      new Date(session.expires_at) <= now ||
      new Date(session.absolute_expires_at) <= now
    ) {
      continue
    }
    const setting = settingOf.get(session.member_id)
    if (setting && setting[input.kind] === false) {
      continue
    }
    recipients.push({
      session_id: session.id,
      token: session.push_token,
      silent: setting
        ? inQuietHours(setting.quiet_hours_start, setting.quiet_hours_end, setting.timezone, now)
        : false,
    })
  }
  return recipients
}

const resolveRecipientsStep = createStep(
  "resolve-store-push-recipients",
  async (input: NotifyStoreMembersInput, { container }) =>
    new StepResponse(await resolveStorePushRecipients(container, input))
)

const sendPushStep = createStep(
  "send-store-push",
  async (
    input: { recipients: Recipient[]; title: string; body: string; data: Record<string, string> },
    { container }
  ) => {
    const provider = getPushProvider()
    if (!provider || !input.recipients.length) {
      return new StepResponse({ sent: 0, dead_session_ids: [] as string[] })
    }
    const messages: PushMessage[] = input.recipients.map((r) => ({
      token: r.token,
      title: input.title,
      body: input.body,
      data: input.data,
      silent: r.silent,
    }))
    const results = await provider.send(messages)
    const deadTokens = new Set(results.filter((r) => r.dead).map((r) => r.token))
    const failed = results.filter((r) => !r.ok && !r.dead)
    if (failed.length) {
      container
        .resolve(ContainerRegistrationKeys.LOGGER)
        .warn(`[push] ${failed.length} of ${results.length} pushes failed: ${failed[0].error}`)
    }
    return new StepResponse({
      sent: results.filter((r) => r.ok).length,
      dead_session_ids: input.recipients.filter((r) => deadTokens.has(r.token)).map((r) => r.session_id),
    })
  }
)

const clearDeadPushTokensStep = createStep(
  "clear-dead-push-tokens",
  async (sessionIds: string[], { container }) => {
    if (sessionIds.length) {
      await container
        .resolve<MemberSessionModuleService>(MercurModules.MEMBER_SESSION)
        .updateMemberDeviceSessions(
          sessionIds.map((id) => ({ id, push_token: null, push_token_updated_at: new Date() }))
        )
    }
    return new StepResponse(sessionIds.length)
  }
)

/** Push one notification to the store members who should get it. */
export const notifyStoreMembersWorkflow = createWorkflow(
  "notify-store-members",
  function (input: NotifyStoreMembersInput) {
    const recipients = resolveRecipientsStep(input)
    const result = sendPushStep(
      transform({ input, recipients }, ({ input, recipients }) => ({
        recipients,
        title: input.title,
        body: input.body,
        data: input.data,
      }))
    )
    clearDeadPushTokensStep(transform({ result }, ({ result }) => result.dead_session_ids))
    return new WorkflowResponse(result)
  }
)

/** Order facts for push texts: number, total, items, branch. */
export async function orderPushContext(container: MedusaContainer, orderId: string) {
  const query = container.resolve(ContainerRegistrationKeys.QUERY)
  const [{ data: orders }, { data: links }] = await Promise.all([
    query.graph({
      entity: "order",
      fields: ["id", "display_id", "total", "currency_code", "items.quantity"],
      filters: { id: orderId },
    }),
    query.graph({ entity: "order_seller", fields: ["seller_id"], filters: { order_id: orderId } }),
  ])
  const order = orders[0] as
    | { id: string; display_id: number; total: number; currency_code: string; items?: { quantity: number }[] }
    | undefined
  const sellerId = (links[0] as { seller_id?: string } | undefined)?.seller_id
  if (!order || !sellerId) {
    return null
  }
  const profile = container.resolve<{
    listOrderExtensions(f: Record<string, unknown>, c: { take: number }): Promise<{ fulfilment_location_id: string | null }[]>
  }>(MercurModules.MARKETPLACE_PROFILE)
  const [extension] = await profile.listOrderExtensions({ order_id: orderId }, { take: 1 })
  const locationId = extension?.fulfilment_location_id ?? null
  let branch = ""
  if (locationId) {
    const { data: locations } = await query.graph({
      entity: "stock_location",
      fields: ["name"],
      filters: { id: locationId },
    })
    branch = (locations[0] as { name?: string } | undefined)?.name ?? ""
  }
  let total = ""
  try {
    total = new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: (order.currency_code ?? "inr").toUpperCase(),
    }).format(Number(order.total ?? 0))
  } catch {
    total = String(order.total ?? "")
  }
  const items = (order.items ?? []).reduce((sum, item) => sum + Number(item.quantity ?? 0), 0)
  return {
    order_id: order.id,
    number: `#${order.display_id}`,
    seller_id: sellerId,
    location_id: locationId,
    branch,
    total,
    items,
  }
}
