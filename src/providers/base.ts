import type { AccountConfig, UsageResult } from "../types";

export interface ProviderAdapter<T extends AccountConfig = AccountConfig> {
  check(account: T): Promise<UsageResult>;
  doctor(account: T): Promise<string[]>;
}
