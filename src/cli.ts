#!/usr/bin/env bun
import { loadConfig } from "./config";
import { renderHuman } from "./render";
import { doctorAccount, runUsage } from "./runner";
import type { ProviderName } from "./types";

interface Args {
  command: "usage" | "doctor";
  config: string;
  json: boolean;
  provider?: ProviderName;
  account?: string;
  concurrency: number;
}

function usage(): never {
  console.error(`Usage:
  aum usage --config config.local.json [--json] [--provider codex|claude|zai] [--account ID]
  aum doctor --config config.local.json [--json]`);
  process.exit(2);
}

function parseArgs(argv: string[]): Args {
  const command = argv[0];
  if (command !== "usage" && command !== "doctor") usage();
  let config = "config.local.json";
  let json = false;
  let provider: ProviderName | undefined;
  let account: string | undefined;
  let concurrency = 8;

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--config") config = argv[++i] ?? usage();
    else if (arg === "--json") json = true;
    else if (arg === "--provider") {
      const value = argv[++i];
      if (value !== "codex" && value !== "claude" && value !== "zai") usage();
      provider = value;
    } else if (arg === "--account") account = argv[++i] ?? usage();
    else if (arg === "--concurrency") {
      const value = Number(argv[++i]);
      if (!Number.isInteger(value) || value < 1 || value > 64) usage();
      concurrency = value;
    } else usage();
  }
  return {
    command,
    config,
    json,
    concurrency,
    ...(provider ? { provider } : {}),
    ...(account ? { account } : {}),
  };
}

const args = parseArgs(process.argv.slice(2));

try {
  const config = await loadConfig(args.config);
  const selected = config.accounts.filter(
    (entry) =>
      (!args.provider || entry.provider === args.provider) &&
      (!args.account || entry.id === args.account),
  );
  if (selected.length === 0) throw new Error("No accounts matched the selected filters");

  if (args.command === "doctor") {
    const checks = await Promise.all(
      selected.map(async (entry) => ({
        id: entry.id,
        provider: entry.provider,
        label: entry.label,
        issues: await doctorAccount(entry),
      })),
    );
    if (args.json) console.log(JSON.stringify({ checks }, null, 2));
    else {
      for (const check of checks) {
        console.log(`${check.issues.length === 0 ? "✓" : "✗"} ${check.label} (${check.provider})`);
        for (const issue of check.issues) console.log(`  - ${issue}`);
      }
    }
    process.exitCode = checks.some((check) => check.issues.length > 0) ? 1 : 0;
  } else {
    const report = await runUsage(selected, args.concurrency);
    if (args.json) {
      console.log(JSON.stringify(report, null, 2));
    } else {
      console.log(renderHuman(report));
      if (report.warnings && report.warnings.length > 0) {
        console.log("\nWarnings:");
        for (const warning of report.warnings) console.log(`  - ${warning}`);
      }
    }
    process.exitCode = report.accounts.some(
      (entry) => entry.status !== "ok" && entry.status !== "partial",
    )
      ? 1
      : 0;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
