import type { AccountConfig, UsageReport, UsageResult } from "./types";
import { claudeAdapter } from "./providers/claude";
import { codexAdapter } from "./providers/codex";
import { zaiAdapter } from "./providers/zai";

export function buildDuplicateWarnings(results: UsageResult[]): string[] {
  const warnings: string[] = [];
  const byProvider = new Map<string, UsageResult[]>();
  for (const result of results) {
    const list = byProvider.get(result.provider) ?? [];
    list.push(result);
    byProvider.set(result.provider, list);
  }
  for (const [provider, list] of byProvider) {
    const seenHashes = new Map<string, string>();
    for (const result of list) {
      const hash = result.identity?.hash;
      if (!hash) {
        warnings.push(`${result.id} (${provider}): account identity could not be proven; cannot detect accidental duplicates`);
        continue;
      }
      const previous = seenHashes.get(hash);
      if (previous) {
        warnings.push(`${result.id} (${provider}) appears to resolve to the same identity as ${previous}`);
      } else {
        seenHashes.set(hash, result.id);
      }
    }
  }
  return warnings;
}

export async function checkAccount(account: AccountConfig): Promise<UsageResult> {
  switch (account.provider) {
    case "codex":
      return codexAdapter.check(account);
    case "claude":
      return claudeAdapter.check(account);
    case "zai":
      return zaiAdapter.check(account);
  }
}

export async function runUsage(accounts: AccountConfig[], concurrency = 8): Promise<UsageReport> {
  const start = performance.now();
  const results: UsageResult[] = new Array(accounts.length);
  let cursor = 0;

  async function worker(): Promise<void> {
    while (true) {
      const index = cursor++;
      if (index >= accounts.length) return;
      const account = accounts[index];
      if (!account) return;
      results[index] = await checkAccount(account);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, accounts.length) }, () => worker()),
  );

  const elapsedMs = Math.round(performance.now() - start);
  const warnings = buildDuplicateWarnings(results);
  return {
    generatedAt: new Date().toISOString(),
    accounts: results,
    elapsedMs,
    warnings,
  };
}

export async function doctorAccount(account: AccountConfig): Promise<string[]> {
  switch (account.provider) {
    case "codex":
      return codexAdapter.doctor(account);
    case "claude":
      return claudeAdapter.doctor(account);
    case "zai":
      return zaiAdapter.doctor(account);
  }
}
