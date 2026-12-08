import { MedusaError } from "@medusajs/framework/utils"
import type {
  IIntegrationProvider,
  IntegrationCategory,
  IntegrationConnectionInput,
  IntegrationProviderDefinition,
  IntegrationTestResult,
  MessagingDeliveryStatus,
  MessagingSendFailure,
  MessagingSendResult,
  MessagingTemplateMessage,
} from "@mercurjs/types"

export type HappileeProviderOptions = {
  /** Happilee open API base URL, e.g. https://api.example.com. Default: HAPPILEE_API_URL. */
  base_url?: string
  /** Request timeout in ms (default 30000). */
  timeout_ms?: number
  /** Country code of the numbers sent to, digits only (default "91"). */
  default_country_code?: string
}

type HappileeResponse = {
  error?: boolean
  message?: string
  message_uid?: string
  status?: string
  data?: { messageId?: string; status?: string | null }
}

const STATUSES: Record<string, MessagingDeliveryStatus> = {
  sent: "sent",
  delivered: "delivered",
  read: "read",
  failed: "failed",
}

/** Refusals that are about the account, not the recipient: stop sending until fixed. */
const ACCOUNT_PROBLEM =
  /not authenticated|invalid api key|integration feature not enabled|api call limit|insufficient wallet|unable to calculate wallet|unable to validate wallet|template not found|does not belong to this project|insufficient candidate parameters|cannot send message/i
/** The recipient can't get messages from this project (unsubscribed or blocked in Happilee). */
const RECIPIENT_REFUSED = /not subscribed|blocked/i
const TRY_AGAIN = /retry|try again/i

const failure = (message: string, flags: Partial<MessagingSendFailure>): MessagingSendFailure =>
  Object.assign(new Error(message), flags) as MessagingSendFailure

/** Network errors raised before the request left this server: safe to retry. */
const NOT_CONNECTED = new Set(["ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "EHOSTUNREACH", "ENETUNREACH", "UND_ERR_CONNECT_TIMEOUT"])

/** A request that got no HTTP answer. `reached`: Happilee may have acted on it. */
type RequestFailure = Error & { reached: boolean }

/**
 * Happilee's own WhatsApp platform (D-054), through the Happilee open API:
 * `sendTemplateMessage` with the store's project API key. Sends pre-approved
 * templates only; opt-outs and blocks are enforced by Happilee, which refuses
 * the send. Message statuses come from a separate open API call (to follow).
 */
export class HappileeIntegrationProvider implements IIntegrationProvider {
  static identifier = "happilee"

  protected readonly options_: Required<HappileeProviderOptions>

  constructor(_container: Record<string, unknown>, options: HappileeProviderOptions = {}) {
    this.options_ = {
      base_url: (options.base_url ?? process.env.HAPPILEE_API_URL ?? "").replace(/\/+$/, ""),
      timeout_ms: options.timeout_ms ?? 30000,
      default_country_code: (options.default_country_code ?? "91").replace(/\D/g, ""),
    }
  }

  getDefinition(): IntegrationProviderDefinition {
    return {
      title: "Happilee WhatsApp",
      description: "Send WhatsApp template messages, such as refill reminders, through your Happilee project.",
      category: "messaging" as IntegrationCategory,
      credential_fields: [
        {
          key: "api_key",
          label: "Happilee API key",
          type: "secret",
          required: true,
          help_text: "Your Happilee project's open API key. The project needs the Integration feature.",
        },
      ],
    }
  }

  async validate({ credentials }: IntegrationConnectionInput) {
    if (!String(credentials.api_key ?? "").trim()) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, "Enter the Happilee API key.")
    }
    this.baseUrl()
  }

  /** Read-only check: list one approved template with the key. */
  async testConnection(input: IntegrationConnectionInput): Promise<IntegrationTestResult> {
    try {
      const { status, body } = await this.request("GET", "/api/v1/getTemplateMessages?limit=1&pageNumber=1", input)
      if (status === 200 && !(body as HappileeResponse | null)?.error) {
        return { ok: true, message: "Connected to Happilee." }
      }
      return { ok: false, message: this.messageOf(body) ?? "Happilee refused the API key." }
    } catch (e) {
      return { ok: false, message: (e as Error).message }
    }
  }

  async sendTemplate(input: IntegrationConnectionInput, message: MessagingTemplateMessage): Promise<MessagingSendResult> {
    const { country_code, phone_number } = this.splitPhone(message.to)
    const params = [...message.params]
    if (message.contact_name) {
      // Happilee's `name` parameter names the contact; it isn't a placeholder.
      params.push({ name: "name", value: message.contact_name })
    }

    let status: number
    let body: unknown
    try {
      ;({ status, body } = await this.request("POST", "/api/v1/sendTemplateMessage", input, {
        candidate_details: { phone_number, country_code },
        template_message_id: message.template,
        template_params: params,
      }))
    } catch (e) {
      const error = e as RequestFailure
      // No answer after the request went out: Happilee may already have sent
      // the message, and it can't spot a resend, so don't retry.
      throw error.reached
        ? failure(`${error.message} The message may have been sent.`, { unknown_outcome: true })
        : failure(error.message, { retryable: true })
    }

    const response = (body ?? {}) as HappileeResponse
    if (status === 200 && response.error === false && response.message_uid) {
      return { message_id: response.message_uid }
    }
    if (status === 429 || status >= 500) {
      throw failure(`Happilee returned ${status}.`, { retryable: true })
    }
    const text = this.messageOf(body) ?? `Happilee refused the message (${status}).`
    if (status === 401 || status === 403 || ACCOUNT_PROBLEM.test(text)) {
      throw failure(text, { halt: true })
    }
    if (RECIPIENT_REFUSED.test(text)) {
      throw failure(text, { unreachable: true })
    }
    if (TRY_AGAIN.test(text) || response.status === "failed") {
      throw failure(text === "failed" ? "Happilee couldn't send the message." : text, { retryable: true })
    }
    throw failure(text, {})
  }

  /**
   * `checkMessageStatus` by WhatsApp message id. Not found or no status yet:
   * null. Any other refusal throws, so the caller checks again later.
   */
  async getMessageStatus(input: IntegrationConnectionInput, messageId: string): Promise<MessagingDeliveryStatus | null> {
    const { status, body } = await this.request("POST", "/api/v1/checkMessageStatus", input, { messageId })
    if (status === 404) {
      return null
    }
    const response = (body ?? {}) as HappileeResponse
    if (status !== 200 || response.error !== false) {
      throw new Error(this.messageOf(body) ?? `Happilee returned ${status}.`)
    }
    return STATUSES[String(response.data?.status ?? "").trim().toLowerCase()] ?? null
  }

  /** `+919000000000` -> `{ country_code: "91", phone_number: "9000000000" }`. */
  protected splitPhone(e164: string) {
    const digits = e164.replace(/\D/g, "")
    const cc = this.options_.default_country_code
    if (!digits.startsWith(cc) || digits.length <= cc.length) {
      throw failure("The phone number isn't in a supported country.", {})
    }
    return { country_code: cc, phone_number: digits.slice(cc.length).replace(/^0+/, "") }
  }

  protected baseUrl(): string {
    if (!this.options_.base_url) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        "Happilee isn't configured on this server (HAPPILEE_API_URL)."
      )
    }
    return this.options_.base_url
  }

  protected messageOf(body: unknown): string | null {
    const response = body as HappileeResponse | string | null
    if (typeof response === "string") {
      return response.slice(0, 300) || null
    }
    return response?.message ? String(response.message).slice(0, 300) : response?.status ?? null
  }

  protected async request(
    method: "GET" | "POST",
    path: string,
    input: IntegrationConnectionInput,
    payload?: unknown
  ): Promise<{ status: number; body: unknown }> {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), this.options_.timeout_ms)
    try {
      const response = await fetch(`${this.baseUrl()}${path}`, {
        method,
        headers: {
          "x-api-key": String(input.credentials.api_key ?? ""),
          ...(payload ? { "Content-Type": "application/json" } : {}),
        },
        body: payload ? JSON.stringify(payload) : undefined,
        signal: controller.signal,
      })
      const text = await response.text()
      let body: unknown = text
      try {
        body = text ? JSON.parse(text) : null
      } catch {
        // Not JSON: keep the text.
      }
      return { status: response.status, body }
    } catch (e) {
      const error = e as Error & { cause?: { code?: string; message?: string } }
      if (error.name === "AbortError") {
        throw Object.assign(new Error("Happilee didn't answer in time."), { reached: true }) as RequestFailure
      }
      // fetch refuses some ports outright ("bad port"): nothing was sent.
      const reached = !NOT_CONNECTED.has(error.cause?.code ?? "") && error.cause?.message !== "bad port"
      throw Object.assign(new Error("Couldn't reach Happilee."), { reached }) as RequestFailure
    } finally {
      clearTimeout(timer)
    }
  }
}
