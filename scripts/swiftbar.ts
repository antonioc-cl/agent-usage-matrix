#!/usr/bin/env bun
import { loadConfig } from "../src/config";
import { runUsage } from "../src/runner";

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const day = d.getDate().toString().padStart(2, "0");
  const month = (d.getMonth() + 1).toString().padStart(2, "0");
  const year = d.getFullYear();
  const hours = d.getHours().toString().padStart(2, "0");
  const minutes = d.getMinutes().toString().padStart(2, "0");
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

const configPath = process.argv[2] || "config.local.json";
const config = await loadConfig(configPath);
const report = await runUsage(config.accounts, 8);

const allRemaining = report.accounts
  .flatMap((a) => a.windows.map((w) => w.remainingPercent ?? 100))
  .filter((r): r is number => typeof r === "number");
const minRemaining = allRemaining.length > 0 ? Math.min(...allRemaining) : 100;

let color = "green";
if (minRemaining < 20) color = "red";
else if (minRemaining < 50) color = "orange";

const hasError = report.accounts.some((a) => a.status !== "ok" && a.status !== "partial");
const titleIcon = hasError ? "⚠️" : "";
const title = `${titleIcon}${minRemaining.toFixed(0)}%`.trim();
console.log(`${title} | dropdown=false`);
console.log("---");
console.log("Account: Session Limit (SL) / Weekly Limit (WL)");
console.log("---");

for (const account of report.accounts) {
  const session = account.windows.find((w) => /session|five|time/i.test(w.name));
  const weekly = account.windows.find((w) => /^weekly$|seven|token/i.test(w.name));
  const sessionText = session?.remainingPercent !== undefined
    ? `${session.remainingPercent.toFixed(0)}%`
    : "—";
  const weeklyText = weekly?.remainingPercent !== undefined
    ? `${weekly.remainingPercent.toFixed(0)}%`
    : "—";

  let line = `${account.label}: ${sessionText} / ${weeklyText}`;
  if (account.status !== "ok") {
    line += ` [${account.status}]`;
  }
  const lineColor = account.status !== "ok" ? "red" : undefined;
  console.log(line + (lineColor ? ` | color=${lineColor}` : ""));
}

console.log("---");
console.log(`Refresh | refresh=true`);
console.log(`Generated at ${formatDateTime(report.generatedAt)}`);
