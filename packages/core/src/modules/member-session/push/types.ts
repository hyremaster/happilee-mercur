export type PushMessage = {
  token: string
  title: string
  body: string
  /** String values only (FCM data payload). */
  data: Record<string, string>
  /** No sound (quiet hours). */
  silent?: boolean
}

export type PushResult = {
  token: string
  ok: boolean
  /** The token is no longer valid: stop sending to it. */
  dead?: boolean
  error?: string
}

export interface PushProvider {
  readonly name: string
  send(messages: PushMessage[]): Promise<PushResult[]>
}
