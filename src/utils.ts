import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { dirname, resolve } from "node:path";

export function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return resolve(homedir(), path.slice(2));
  return resolve(path);
}

export function stableHash(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 24);
}

export function hashAccountId(value: string): string {
  return stableHash(value.trim().toLowerCase());
}

export function hashEmail(value: string): string {
  return stableHash(value.trim().toLowerCase());
}

export function claudeKeychainService(credentialsFile: string): string {
  const dir = dirname(expandHome(credentialsFile));
  const suffix = createHash("sha256").update(dir).digest("hex").slice(0, 8);
  return `Claude Code-credentials-${suffix}`;
}

export function clampPercent(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.max(0, Math.min(100, value));
}

export function toIso(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    const millis = value < 10_000_000_000 ? value * 1000 : value;
    const date = new Date(millis);
    return Number.isNaN(date.valueOf()) ? undefined : date.toISOString();
  }
  if (typeof value !== "string" || value.trim() === "") return undefined;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? undefined : date.toISOString();
}

export function decodeJwtPayload(token: string): Record<string, unknown> | undefined {
  const parts = token.split(".");
  if (parts.length !== 3 || !parts[1]) return undefined;
  try {
    const normalized = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
    return JSON.parse(Buffer.from(padded, "base64").toString("utf8")) as Record<string, unknown>;
  } catch {
    return undefined;
  }
}

export async function readJsonFile(path: string): Promise<Record<string, unknown>> {
  const file = Bun.file(expandHome(path));
  if (!(await file.exists())) throw new Error(`Credential file not found: ${expandHome(path)}`);
  const value: unknown = await file.json();
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`Expected a JSON object in ${expandHome(path)}`);
  }
  return value as Record<string, unknown>;
}

export async function fetchJson(
  url: string,
  init: RequestInit,
  timeoutMs = 20_000,
): Promise<Record<string, unknown>> {
  if (!url.startsWith("https://")) throw new Error("Refusing non-HTTPS provider endpoint");
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Provider returned HTTP ${response.status}: ${text.slice(0, 300)}`);
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error("response was not a JSON object");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    throw new Error(`Invalid provider JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
}

export function redactError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/Bearer\s+[A-Za-z0-9._~-]+/gi, "Bearer [REDACTED]")
    .replace(/sk-[A-Za-z0-9_-]+/gi, "sk-[REDACTED]")
    .replace(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/gi, "[REDACTED_EMAIL]");
}

export async function readKeychainPassword(service: string, account?: string): Promise<string> {
  const args = ["find-generic-password", "-s", service, "-w"];
  if (account) args.push("-a", account);
  const proc = Bun.spawn(["security", ...args], { stdout: "pipe", stderr: "pipe" });
  const [out, err] = await Promise.all([
    new Response(proc.stdout).text(),
    new Response(proc.stderr).text(),
  ]);
  const exitCode = await proc.exited;
  if (exitCode !== 0) {
    throw new Error(`Keychain lookup failed for ${service}: ${err.trim() || out.trim()}`);
  }
  return out.trim();
}

export function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}
