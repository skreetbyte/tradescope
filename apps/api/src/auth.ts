import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";

function digest(value: string): Buffer {
  return createHash("sha256").update(value).digest();
}

/** Constant-time comparison over fixed-size digests. */
export function tokenMatches(
  provided: string | null | undefined,
  expected: string,
): boolean {
  if (!provided || !expected) return false;
  return timingSafeEqual(digest(provided), digest(expected));
}

export function bearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

export function requestToken(request: IncomingMessage | undefined): string | null {
  if (!request?.url) return null;
  try {
    return new URL(request.url, "http://localhost").searchParams.get("token");
  } catch {
    return null;
  }
}
