/** An expected failure with the HTTP status and code the API returns. */
export class UpiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string
  ) {
    super(message)
    this.name = "UpiError"
  }
}

export class UpiCartBusyError extends UpiError {
  constructor() {
    super(503, "CART_BUSY", "Payment is being processed, please retry.")
    this.name = "UpiCartBusyError"
  }
}
