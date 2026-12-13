/** Pure URL handling so it can be tested without native modules. */
export function normalizeApiUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed);
  if (hasScheme && !/^https?:\/\//i.test(trimmed)) return null;

  const candidate = hasScheme ? trimmed : `http://${trimmed}`;

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname) return null;
    const path = url.pathname.replace(/\/+$/, "");
    return `${url.protocol}//${url.host}${path}`;
  } catch {
    return null;
  }
}

export function toWsUrl(apiUrl: string): string {
  return `${apiUrl.replace(/^http/, "ws")}/v1/stream`;
}

/** Attach the API token to a websocket URL; REST uses an Authorization header. */
export function appendToken(url: string, token: string | null | undefined): string {
  const trimmed = token?.trim();
  if (!trimmed) return url;
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}token=${encodeURIComponent(trimmed)}`;
}
