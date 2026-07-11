import type { AccountConfig, AppConfig } from "./types";
import { expandHome } from "./utils";

function requiredString(obj: Record<string, unknown>, key: string): string {
  const value = obj[key];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`Account is missing required string "${key}"`);
  }
  return value;
}

function parseAccount(value: unknown): AccountConfig {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Each account must be an object");
  }
  const obj = value as Record<string, unknown>;
  const provider = requiredString(obj, "provider");
  const base = {
    id: requiredString(obj, "id"),
    label: requiredString(obj, "label"),
    ...(typeof obj.endpoint === "string" ? { endpoint: obj.endpoint } : {}),
  };

  if (provider === "codex") {
    return { ...base, provider, authFile: requiredString(obj, "authFile") };
  }
  if (provider === "claude") {
    const account: import("./types").ClaudeAccount = {
      ...base,
      provider,
      credentialsFile: requiredString(obj, "credentialsFile"),
      ...(typeof obj.keychainService === "string" ? { keychainService: obj.keychainService } : {}),
    };
    return account;
  }
  if (provider === "zai") {
    const scope = obj.scope === "team" ? "team" : "personal";
    const region = obj.region === "china" ? "china" : "global";
    const account: import("./types").ZaiAccount = {
      ...base,
      provider,
      tokenEnv: requiredString(obj, "tokenEnv"),
      scope,
      region,
      ...(typeof obj.organizationId === "string" ? { organizationId: obj.organizationId } : {}),
      ...(typeof obj.projectId === "string" ? { projectId: obj.projectId } : {}),
    };
    if (scope === "team" && (!account.organizationId || !account.projectId)) {
      throw new Error(`Z.ai team account "${base.id}" requires organizationId and projectId`);
    }
    return account;
  }
  throw new Error(`Unsupported provider: ${provider}`);
}

export async function loadConfig(path: string): Promise<AppConfig> {
  const file = Bun.file(expandHome(path));
  if (!(await file.exists())) throw new Error(`Config not found: ${expandHome(path)}`);
  const raw: unknown = await file.json();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Config must be a JSON object");
  }
  const accounts = (raw as Record<string, unknown>).accounts;
  if (!Array.isArray(accounts) || accounts.length === 0) {
    throw new Error("Config must contain a non-empty accounts array");
  }
  const parsed = accounts.map(parseAccount);
  const ids = new Set<string>();
  for (const account of parsed) {
    if (ids.has(account.id)) throw new Error(`Duplicate account id: ${account.id}`);
    ids.add(account.id);
  }
  return { accounts: parsed };
}
