export class ProviderError extends Error {
  constructor(
    public readonly providerId: string,
    public readonly code: string,
    message: string,
    public readonly status: number | null = null,
    public readonly retryable = true,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export interface FetchJsonOptions {
  providerId: string;
  timeoutMs?: number;
}

export async function fetchJson(
  url: string,
  options: FetchJsonOptions,
): Promise<unknown> {
  const timeoutMs = options.timeoutMs ?? 10_000;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        accept: "application/json",
        "user-agent": "TradeScope/0.1 (market data validation)",
      },
    });

    if (!response.ok) {
      throw new ProviderError(
        options.providerId,
        `HTTP_${response.status}`,
        `${options.providerId} returned HTTP ${response.status}`,
        response.status,
        response.status === 429 || response.status >= 500,
      );
    }

    const text = await response.text();
    try {
      return JSON.parse(text) as unknown;
    } catch {
      throw new ProviderError(
        options.providerId,
        "INVALID_JSON",
        `${options.providerId} returned invalid JSON`,
        response.status,
      );
    }
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    if (error instanceof Error && error.name === "AbortError") {
      throw new ProviderError(
        options.providerId,
        "TIMEOUT",
        `${options.providerId} timed out after ${timeoutMs}ms`,
      );
    }
    throw new ProviderError(
      options.providerId,
      "NETWORK",
      `${options.providerId} network error: ${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    clearTimeout(timer);
  }
}
