import type { CodexAccount, IdentityProof, UsageResult, UsageWindow } from "../types";
import { clampPercent, decodeJwtPayload, fetchJson, hashAccountId, hashEmail, readJsonFile, redactError, toIso } from "../utils";
import type { ProviderAdapter } from "./base";

const DEFAULT_ENDPOINT = "https://chatgpt.com/backend-api/wham/usage";

function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function percentFromWindow(obj: Record<string, unknown>): { used?: number; remaining?: number } {
  const used = clampPercent(
    obj.used_percent ?? obj.utilization ?? obj.percent_used ?? obj.usedPercent,
  );
  const remaining = clampPercent(
    obj.remaining_percent ?? obj.percent_remaining ?? obj.remainingPercent,
  );
  if (used !== undefined) return { used, remaining: 100 - used };
  if (remaining !== undefined) return { used: 100 - remaining, remaining };
  return {};
}

function parseRateWindow(name: string, value: unknown): UsageWindow | undefined {
  const obj = asObject(value);
  if (!obj) return undefined;
  const pct = percentFromWindow(obj);
  if (pct.used === undefined) return undefined;
  const resetsAt = toIso(obj.reset_at ?? obj.resets_at ?? obj.resetAt);
  const windowMinutes =
    typeof obj.limit_window_seconds === "number"
      ? Math.round(obj.limit_window_seconds / 60)
      : typeof obj.window_minutes === "number"
        ? obj.window_minutes
        : undefined;
  return {
    name,
    usedPercent: pct.used,
    ...(pct.remaining !== undefined ? { remainingPercent: pct.remaining } : {}),
    ...(windowMinutes !== undefined ? { windowMinutes } : {}),
    ...(resetsAt ? { resetsAt } : {}),
  };
}

export function parseCodexUsage(payload: Record<string, unknown>): UsageWindow[] {
  const rateLimit = asObject(payload.rate_limit ?? payload.rateLimit) ?? payload;
  const primary = parseRateWindow(
    "session",
    rateLimit.primary_window ?? rateLimit.primary ?? rateLimit.session,
  );
  const secondary = parseRateWindow(
    "weekly",
    rateLimit.secondary_window ?? rateLimit.secondary ?? rateLimit.weekly,
  );

  const extraRaw = rateLimit.additional_rate_limits ?? rateLimit.additionalRateLimits;
  const extras: UsageWindow[] = [];
  if (Array.isArray(extraRaw)) {
    for (const [index, item] of extraRaw.entries()) {
      const obj = asObject(item);
      if (!obj) continue;
      const name =
        typeof obj.name === "string"
          ? obj.name
          : typeof obj.label === "string"
            ? obj.label
            : `extra_${index + 1}`;
      const parsed = parseRateWindow(name, obj);
      if (parsed) extras.push(parsed);
    }
  }
  return [primary, secondary, ...extras].filter((window): window is UsageWindow => Boolean(window));
}

async function auth(account: CodexAccount): Promise<{
  accessToken: string;
  accountId?: string;
  email?: string;
  plan?: string;
  identity: IdentityProof;
}> {
  const raw = await readJsonFile(account.authFile);
  const tokens = asObject(raw.tokens);
  if (!tokens || typeof tokens.access_token !== "string") {
    throw new Error("Codex OAuth access_token not found in auth.json");
  }
  const claims =
    typeof tokens.id_token === "string" ? decodeJwtPayload(tokens.id_token) : undefined;
  const authClaims = claims ? asObject(claims["https://api.openai.com/auth"]) : undefined;
  const email = typeof claims?.email === "string" ? claims.email : undefined;
  const accountId = typeof tokens.account_id === "string" ? tokens.account_id : undefined;
  const identitySource = accountId ? "account_id" : email ? "email" : undefined;
  const identityHash = accountId
    ? hashAccountId(accountId)
    : email
      ? hashEmail(email)
      : undefined;
  return {
    accessToken: tokens.access_token,
    ...(accountId ? { accountId } : {}),
    ...(email ? { email } : {}),
    ...(typeof authClaims?.chatgpt_plan_type === "string"
      ? { plan: authClaims.chatgpt_plan_type }
      : {}),
    identity: {
      ...(identityHash ? { hash: identityHash } : {}),
      ...(identitySource ? { source: identitySource } : {}),
      ...(identityHash ? {} : { warning: "Could not derive stable identity from auth.json" }),
    },
  };
}

export const codexAdapter: ProviderAdapter<CodexAccount> = {
  async check(account): Promise<UsageResult> {
    const checkedAt = new Date().toISOString();
    try {
      const identity = await auth(account);
      const headers: Record<string, string> = {
        Authorization: `Bearer ${identity.accessToken}`,
        Accept: "application/json",
      };
      if (identity.accountId) headers["ChatGPT-Account-Id"] = identity.accountId;
      const payload = await fetchJson(account.endpoint ?? DEFAULT_ENDPOINT, { headers });
      const windows = parseCodexUsage(payload);
      const plan =
        typeof payload.plan_type === "string"
          ? payload.plan_type
          : typeof payload.plan === "string"
            ? payload.plan
            : identity.plan;
      return {
        id: account.id,
        provider: account.provider,
        label: account.label,
        status: windows.length > 0 ? "ok" : "partial",
        windows,
        checkedAt,
        source: "chatgpt-wham-usage",
        identity: identity.identity,
        ...(plan ? { plan } : {}),
        ...(windows.length === 0 ? { error: "Provider returned no recognized usage windows" } : {}),
      };
    } catch (error) {
      return {
        id: account.id,
        provider: account.provider,
        label: account.label,
        status: /token|auth\.json|not found|HTTP 401|HTTP 403|Invalid JSON|Expected a JSON object|Failed to parse JSON/i.test(String(error)) ? "auth_error" : "provider_error",
        windows: [],
        checkedAt,
        error: redactError(error),
      };
    }
  },

  async doctor(account): Promise<string[]> {
    const issues: string[] = [];
    try {
      await auth(account);
    } catch (error) {
      issues.push(redactError(error));
    }
    return issues;
  },
};
