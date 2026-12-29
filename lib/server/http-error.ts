export class HttpError extends Error {
  constructor(public status: number, message: string, public source?: "coingecko" | "coinmarketcap") {
    super(message);
  }
}
/** The provider refuses more calls: "quota" = plan credits used up, "rate" = still 429 after retries. */
export class LimitError extends HttpError {
  constructor(source: "coingecko" | "coinmarketcap", public kind: "quota" | "rate", message: string) {
    super(429, message, source);
  }
}
