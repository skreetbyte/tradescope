import * as FileSystem from "expo-file-system/legacy";
import { normalizeApiUrl, toWsUrl } from "./server-url";

const DEFAULT_API = normalizeApiUrl(
  process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:8080",
) as string;

const FILE = `${FileSystem.documentDirectory ?? ""}server.json`;

export interface ServerConfig {
  apiUrl: string;
  apiToken: string;
}

let current: ServerConfig = { apiUrl: DEFAULT_API, apiToken: "" };

export function defaultApiUrl(): string {
  return DEFAULT_API;
}

export function getServerConfig(): ServerConfig {
  return current;
}

export function getWsUrl(): string {
  return toWsUrl(current.apiUrl);
}

export async function loadServerConfig(): Promise<ServerConfig> {
  if (!FileSystem.documentDirectory) return current;
  try {
    const raw = await FileSystem.readAsStringAsync(FILE);
    const parsed = JSON.parse(raw) as { apiUrl?: string; apiToken?: string };
    const apiUrl = parsed.apiUrl ? normalizeApiUrl(parsed.apiUrl) : null;
    if (apiUrl) {
      current = {
        apiUrl,
        apiToken: typeof parsed.apiToken === "string" ? parsed.apiToken.trim() : "",
      };
    }
  } catch {
    // No saved override yet; keep the build-time default.
  }
  return current;
}

export async function saveServerConfig(
  inputUrl: string,
  inputToken: string,
): Promise<ServerConfig | null> {
  const apiUrl = normalizeApiUrl(inputUrl);
  if (!apiUrl) return null;
  const next = { apiUrl, apiToken: inputToken.trim() };
  current = next;
  if (FileSystem.documentDirectory) {
    await FileSystem.writeAsStringAsync(FILE, JSON.stringify(next));
  }
  return next;
}

export async function clearServerConfig(): Promise<ServerConfig> {
  current = { apiUrl: DEFAULT_API, apiToken: "" };
  if (FileSystem.documentDirectory) {
    try {
      await FileSystem.deleteAsync(FILE, { idempotent: true });
    } catch {
      // The override file may not exist.
    }
  }
  return current;
}
