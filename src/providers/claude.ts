import type { ClaudeAccount, IdentityProof, UsageResult, UsageWindow } from "../types";
import { fetchJson, readJsonFile, readKeychainPassword, redactError, toIso, clampPercent, hashAccountId, claudeKeychainService, expandHome } from "../utils";
import type { ProviderAdapter } from "./base";
import { dirname } from "node:path";

const DEFAULT_ENDPOINT = "https://api.anthropic.com/api/oauth/usage";

async function readClaudeMetadata(credentialsFile: string): Promise<Record<string, unknown>> {
  const metaPath = `${dirname(expandHome(credentialsFile))}/.claude.json`;
  return readJsonFile(metaPath).catch(() => ({}));
}

function claudeIdentity(payload: Record<string, unknown>, metadata: Record<string, unknown>): IdentityProof {
  const accountId = typeof payload.account_id === "string" ? payload.account_id : undefined;
  if (accountId) {
    return { hash: hashAccountId(accountId), source: "account_id" };
  }
  const oauthAccount = metadata.oauthAccount;
  if (oauthAccount && typeof oauthAccount === "object" && !Array.isArray(oauthAccount)) {
    const obj = oauthAccount as Record<string, unknown>;
    const accountUuid = typeof obj.accountUuid === "string" ? obj.accountUuid : undefined;
    if (accountUuid) {
      return { hash: hashAccountId(accountUuid), source: "claude.json accountUuid" };
    }
  }
  const userID = typeof metadata.userID === "string" ? metadata.userID : undefined;
  if (userID) {
    return { hash: hashAccountId(userID), source: "claude.json userID" };
  }
  return { warning: "No stable identity available from provider response or Claude metadata" };
}

function parseWindow(name: string, value: unknown, minutes: number): UsageWindow | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const obj = value as Record<string, unknown>;
  const usedPercent = clampPercent(obj.utilization);
  if (usedPercent === undefined) return undefined;
  const resetsAt = toIso(obj.resets_at);
  return {
    name,
    usedPercent,
    remainingPercent: 100 - usedPercent,
    windowMinutes: minutes,
    ...(resetsAt ? { resetsAt } : {}),
  };
}

export function parseClaudeUsage(payload: Record<string, unknown>): {
  windows: UsageWindow[];
} {
  return {
    windows: [
      parseWindow("session", payload.five_hour, 300),
      parseWindow("weekly", payload.seven_day, 10_080),
      parseWindow("weekly_opus", payload.seven_day_opus, 10_080),
      parseWindow("weekly_sonnet", payload.seven_day_sonnet, 10_080),
    ].filter((window): window is UsageWindow => Boolean(window)),
  };
}

async function credentials(account: ClaudeAccount): Promise<{ token: string; expiresAt?: number }> {
  let raw: Record<string, unknown>;
  try {
    raw = await readJsonFile(account.credentialsFile);
  } catch (fileError) {
    const service = account.keychainService ?? claudeKeychainService(account.credentialsFile);
    try {
      const password = await readKeychainPassword(service);
      const parsed: unknown = JSON.parse(password);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("Keychain credential was not a JSON object");
      }
      raw = parsed as Record<string, unknown>;
    } catch (keychainError) {
      const message = keychainError instanceof Error ? keychainError.message : String(keychainError);
      throw new Error(`No credential file and keychain lookup failed: ${message}`);
    }
  }
  const oauth = raw.claudeAiOauth;
  if (!oauth || typeof oauth !== "object" || Array.isArray(oauth)) {
    throw new Error("claudeAiOauth object not found");
  }
  const obj = oauth as Record<string, unknown>;
  if (typeof obj.accessToken !== "string" || obj.accessToken.length < 10) {
    throw new Error("Claude OAuth accessToken not found");
  }
  if (typeof obj.expiresAt === "number" && obj.expiresAt <= Date.now()) {
    throw new Error("Claude OAuth token is expired");
  }
  return {
    token: obj.accessToken,
    ...(typeof obj.expiresAt === "number" ? { expiresAt: obj.expiresAt } : {}),
  };
}

export const claudeAdapter: ProviderAdapter<ClaudeAccount> = {
  async check(account): Promise<UsageResult> {
    const checkedAt = new Date().toISOString();
    try {
      const { token } = await credentials(account);
      const [payload, metadata] = await Promise.all([
        fetchJson(account.endpoint ?? DEFAULT_ENDPOINT, {
          headers: {
            Authorization: `Bearer ${token}`,
            "anthropic-beta": "oauth-2025-04-20",
            Accept: "application/json",
          },
        }),
        readClaudeMetadata(account.credentialsFile),
      ]);
      const parsed = parseClaudeUsage(payload);
      return {
        id: account.id,
        provider: account.provider,
        label: account.label,
        status: parsed.windows.length > 0 ? "ok" : "partial",
        source: "claude-oauth-usage",
        windows: parsed.windows,
        checkedAt,
        identity: claudeIdentity(payload, metadata),
        ...(parsed.windows.length === 0 ? { error: "Provider returned no recognized usage windows" } : {}),
      };
    } catch (error) {
      return {
        id: account.id,
        provider: account.provider,
        label: account.label,
        status: /token|credential|claudeAiOauth|not found/i.test(String(error)) ? "auth_error" : "provider_error",
        windows: [],
        checkedAt,
        error: redactError(error),
      };
    }
  },

  async doctor(account): Promise<string[]> {
    const issues: string[] = [];
    try {
      await credentials(account);
    } catch (error) {
      issues.push(redactError(error));
    }
    return issues;
  },
};
