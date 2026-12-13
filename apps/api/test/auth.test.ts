import type { IncomingMessage } from "node:http";
import { describe, expect, it } from "vitest";
import { bearerToken, requestToken, tokenMatches } from "../src/auth";

const request = (url?: string): IncomingMessage =>
  ({ url }) as IncomingMessage;

describe("API token auth", () => {
  it("accepts only the configured token", () => {
    expect(tokenMatches("s3cret", "s3cret")).toBe(true);
    expect(tokenMatches("s3cret", "other")).toBe(false);
    expect(tokenMatches("", "s3cret")).toBe(false);
    expect(tokenMatches(null, "s3cret")).toBe(false);
    expect(tokenMatches("s3cret", "")).toBe(false);
  });

  it("parses a bearer header case-insensitively", () => {
    expect(bearerToken("Bearer abc123")).toBe("abc123");
    expect(bearerToken("bearer   abc123  ")).toBe("abc123");
    expect(bearerToken("Basic abc123")).toBeNull();
    expect(bearerToken(undefined)).toBeNull();
  });

  it("reads a websocket token from the query string", () => {
    expect(requestToken(request("/v1/stream?token=abc123"))).toBe("abc123");
    expect(requestToken(request("/v1/stream"))).toBeNull();
    expect(requestToken(request())).toBeNull();
    expect(requestToken(request("http://["))).toBeNull();
  });
});
