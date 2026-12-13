import { describe, expect, it } from "vitest";
import { appendToken, normalizeApiUrl, toWsUrl } from "../src/lib/server-url";

describe("normalizeApiUrl", () => {
  it("accepts a bare host and assumes http", () => {
    expect(normalizeApiUrl(" 192.168.1.20:8080 ")).toBe(
      "http://192.168.1.20:8080",
    );
    expect(normalizeApiUrl("10.0.2.2:8080")).toBe("http://10.0.2.2:8080");
  });

  it("preserves https and a base path, dropping trailing slashes", () => {
    expect(normalizeApiUrl("https://api.example.com/")).toBe(
      "https://api.example.com",
    );
    expect(normalizeApiUrl("https://example.com/gold/v1/")).toBe(
      "https://example.com/gold/v1",
    );
  });

  it("rejects empty and non-http values", () => {
    expect(normalizeApiUrl("")).toBeNull();
    expect(normalizeApiUrl("   ")).toBeNull();
    expect(normalizeApiUrl("ftp://example.com")).toBeNull();
    expect(normalizeApiUrl("http://")).toBeNull();
  });

  it("drops credentials, query and fragment so the stream URL stays clean", () => {
    expect(normalizeApiUrl("http://user:pass@host:8080/?a=1#x")).toBe(
      "http://host:8080",
    );
  });
});

describe("toWsUrl", () => {
  it("maps http to ws and https to wss", () => {
    expect(toWsUrl("http://10.0.2.2:8080")).toBe("ws://10.0.2.2:8080/v1/stream");
    expect(toWsUrl("https://api.example.com")).toBe(
      "wss://api.example.com/v1/stream",
    );
  });
});

describe("appendToken", () => {
  it("adds an encoded token and keeps an existing query", () => {
    expect(appendToken("wss://api.example.com/v1/stream", "a b&c")).toBe(
      "wss://api.example.com/v1/stream?token=a%20b%26c",
    );
    expect(appendToken("ws://host/v1/stream?x=1", "abc")).toBe(
      "ws://host/v1/stream?x=1&token=abc",
    );
  });

  it("leaves the URL untouched without a token", () => {
    const url = "wss://api.example.com/v1/stream";
    expect(appendToken(url, "")).toBe(url);
    expect(appendToken(url, "   ")).toBe(url);
  });
});
