export type ProviderName = "codex" | "claude" | "zai";
export type ResultStatus =
  | "ok"
  | "partial"
  | "auth_error"
  | "provider_error"
  | "config_error"
  | "unsupported";

export interface UsageWindow {
  name: string;
  usedPercent?: number;
  remainingPercent?: number;
  windowMinutes?: number;
  resetsAt?: string;
  rawType?: string;
}

export interface IdentityProof {
  /** Stable, irreversible hash of non-secret identity fields. */
  hash?: string;
  /** Field(s) used to derive the hash, e.g. "account_id", "email". */
  source?: string;
  /** Human-readable warning when identity could not be proven. */
  warning?: string;
}

interface BaseAccount {
  id: string;
  label: string;
  provider: ProviderName;
  endpoint?: string;
}

export interface CodexAccount extends BaseAccount {
  provider: "codex";
  authFile: string;
}

export interface ClaudeAccount extends BaseAccount {
  provider: "claude";
  credentialsFile: string;
  /** Optional explicit macOS Keychain service name. */
  keychainService?: string;
}

export interface ZaiAccount extends BaseAccount {
  provider: "zai";
  tokenEnv: string;
  region?: "global" | "china";
  scope?: "personal" | "team";
  organizationId?: string;
  projectId?: string;
}

export type AccountConfig = CodexAccount | ClaudeAccount | ZaiAccount;

export interface AppConfig {
  accounts: AccountConfig[];
}

export interface UsageResult {
  id: string;
  provider: ProviderName;
  label: string;
  status: ResultStatus;
  accountEmail?: string;
  plan?: string;
  source?: string;
  windows: UsageWindow[];
  checkedAt: string;
  error?: string;
  identity?: IdentityProof;
}

export interface UsageReport {
  generatedAt: string;
  accounts: UsageResult[];
  warnings?: string[];
  elapsedMs?: number;
}
