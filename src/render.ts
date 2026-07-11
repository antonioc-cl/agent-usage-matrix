import type { UsageReport, UsageResult, UsageWindow } from "./types";

function pct(window: UsageWindow | undefined): string {
  if (!window || window.remainingPercent === undefined) return "—";
  return `${window.remainingPercent.toFixed(1)}% left`;
}

function reset(window: UsageWindow | undefined): string {
  return window?.resetsAt ? new Date(window.resetsAt).toLocaleString() : "—";
}

function findWindow(result: UsageResult, matcher: RegExp): UsageWindow | undefined {
  return result.windows.find((window) => matcher.test(window.name));
}

export function renderHuman(report: UsageReport): string {
  const rows = report.accounts.map((result) => {
    const session = findWindow(result, /session|five|time/i);
    const weekly = findWindow(result, /^weekly$|seven|token/i);
    return {
      Provider: result.provider,
      Account: result.label,
      Status: result.status,
      Session: pct(session),
      "Session reset": reset(session),
      Weekly: pct(weekly),
      "Weekly reset": reset(weekly),
      Plan: result.plan ?? "—",
      Error: result.error ?? "",
    };
  });
  return Bun.inspect.table(rows, {
    colors: process.stdout.isTTY,
  });
}
