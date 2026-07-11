import type { IdentityProof, UsageResult, UsageWindow, ZaiAccount } from "../types";
import { clampPercent, fetchJson, hashAccountId, redactError, toIso } from "../utils";
import type { ProviderAdapter } from "./base";

function asObject(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function inferMinutes(obj: Record<string, unknown>): number | undefined {
  const number =
    typeof obj.number === "number"
      ? obj.number
      : typeof obj.duration === "number"
        ? obj.duration
        : undefined;
  const unit =
    typeof obj.unit === "string"
      ? obj.unit.toLowerCase()
      : typeof obj.timeUnit === "string"
        ? obj.timeUnit.toLowerCase()
        : undefined;
  if (number === undefined || !unit) return undefined;
  if (unit.startsWith("min")) return number;
  if (unit.startsWith("hour")) return number * 60;
  if (unit.startsWith("day")) return number * 1440;
  return undefined;
}

function parseLimit(value: unknown, index: number): UsageWindow | undefined {
  const obj = asObject(value);
  if (!obj) return undefined;
  const rawType =
    typeof obj.type === "string"
      ? obj.type
      : typeof obj.limitType === "string"
        ? obj.limitType
        : `LIMIT_${index + 1}`;

  const used = clampPercent(
    obj.usedPercent ?? obj.used_percent ?? obj.percentage ?? obj.utilization,
  );
  const remaining = clampPercent(obj.remainingPercent ?? obj.remaining_percent);
  let usedPercent = used;
  let remainingPercent = remaining;

  if (usedPercent === undefined && remainingPercent !== undefined) usedPercent = 100 - remainingPercent;
  if (remainingPercent === undefined && usedPercent !== undefined) remainingPercent = 100 - usedPercent;

  if (usedPercent === undefined) {
    const current = typeof obj.currentValue === "number" ? obj.currentValue : obj.used;
    const total = typeof obj.totalValue === "number" ? obj.totalValue : obj.limit;
    if (typeof current === "number" && typeof total === "number" && total > 0) {
      usedPercent = clampPercent((current / total) * 100);
      remainingPercent = usedPercent === undefined ? undefined : 100 - usedPercent;
    }
  }
  if (usedPercent === undefined) return undefined;

  const normalized = rawType.toUpperCase();
  const name = normalized.includes("TIME")
    ? "session"
    : normalized.includes("TOKEN")
      ? "weekly"
      : rawType.toLowerCase();

  const resetsAt = toIso(obj.nextResetTime ?? obj.next_reset_time ?? obj.resetsAt);
  const windowMinutes = inferMinutes(obj);

  return {
    name,
    rawType,
    usedPercent,
    ...(remainingPercent !== undefined ? { remainingPercent } : {}),
    ...(windowMinutes !== undefined ? { windowMinutes } : {}),
    ...(resetsAt ? { resetsAt } : {}),
  };
}

function extractIdentity(payload: Record<string, unknown>): IdentityProof {
  const data = (asObject(payload.data) ?? payload) as Record<string, unknown>;
  const accountId =
    typeof data.accountId === "string"
      ? data.accountId
      : typeof data.account_id === "string"
        ? data.account_id
        : undefined;
  const orgId =
    typeof data.organizationId === "string"
      ? data.organizationId
      : typeof data.organization_id === "string"
        ? data.organization_id
        : undefined;
  const source = accountId ? "account_id" : orgId ? "organization_id" : undefined;
  const hash = accountId ? hashAccountId(accountId) : orgId ? hashAccountId(orgId) : undefined;
  return {
    ...(hash ? { hash } : {}),
    ...(source ? { source } : {}),
    ...(hash ? {} : { warning: "Provider response did not include a stable identity field" }),
  };
}

export function parseZaiUsage(payload: Record<string, unknown>): {
  windows: UsageWindow[];
  plan?: string;
  identity: IdentityProof;
} {
  const data = asObject(payload.data) ?? payload;
  const rawLimits = data.limits;
  const windows = Array.isArray(rawLimits)
    ? rawLimits
        .map(parseLimit)
        .filter((window): window is UsageWindow => Boolean(window))
    : [];
  const planCandidate = data.planName ?? data.plan ?? data.plan_type ?? data.packageName;
  return {
    windows,
    identity: extractIdentity(payload),
    ...(typeof planCandidate === "string" ? { plan: planCandidate } : {}),
  };
}

function endpoint(account: ZaiAccount): string {
  if (account.endpoint) return account.endpoint;
  const host = account.region === "china" ? "https://open.bigmodel.cn" : "https://api.z.ai";
  const suffix =
    account.scope === "team"
      ? "/api/monitor/usage/quota/limit?type=2"
      : "/api/monitor/usage/quota/limit";
  return `${host}${suffix}`;
}

function token(account: ZaiAccount): string {
  const value = process.env[account.tokenEnv];
  if (!value || value.trim() === "") {
    throw new Error(`Environment variable ${account.tokenEnv} is missing`);
  }
  return value.trim();
}

export const zaiAdapter: ProviderAdapter<ZaiAccount> = {
  async check(account): Promise<UsageResult> {
    const checkedAt = new Date().toISOString();
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${token(account)}`,
        Accept: "application/json",
      };
      if (account.scope === "team") {
        headers["Bigmodel-Organization"] = account.organizationId!;
        headers["Bigmodel-Project"] = account.projectId!;
      }
      const payload = await fetchJson(endpoint(account), { headers });
      const parsed = parseZaiUsage(payload);
      return {
        id: account.id,
        provider: account.provider,
        label: account.label,
        status: parsed.windows.length > 0 ? "ok" : "partial",
        windows: parsed.windows,
        checkedAt,
        source: account.scope === "team" ? "zai-team-quota" : "zai-personal-quota",
        identity: parsed.identity,
        ...(parsed.plan ? { plan: parsed.plan } : {}),
        ...(parsed.windows.length === 0
          ? { error: "Provider returned no recognized quota limits" }
          : {}),
      };
    } catch (error) {
      return {
        id: account.id,
        provider: account.provider,
        label: account.label,
        status: /environment variable|missing|HTTP 401|HTTP 403|HTTP 429/i.test(String(error))
          ? "auth_error"
          : "provider_error",
        windows: [],
        checkedAt,
        error: redactError(error),
      };
    }
  },

  async doctor(account): Promise<string[]> {
    const issues: string[] = [];
    try {
      token(account);
    } catch (error) {
      issues.push(redactError(error));
    }
    if (account.scope === "team" && (!account.organizationId || !account.projectId)) {
      issues.push("Team usage requires organizationId and projectId");
    }
    return issues;
  },
};
