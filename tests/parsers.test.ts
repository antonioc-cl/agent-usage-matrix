import { describe, expect, test } from "bun:test";
import { parseClaudeUsage } from "../src/providers/claude";
import { parseCodexUsage } from "../src/providers/codex";
import { parseZaiUsage } from "../src/providers/zai";

describe("Claude parser", () => {
  test("maps session and weekly windows", () => {
    const { windows } = parseClaudeUsage({
      five_hour: { utilization: 18, resets_at: "2026-07-11T20:00:00Z" },
      seven_day: { utilization: 44, resets_at: "2026-07-15T00:00:00Z" },
    });
    expect(windows).toHaveLength(2);
    expect(windows[0]?.name).toBe("session");
    expect(windows[0]?.remainingPercent).toBe(82);
    expect(windows[1]?.name).toBe("weekly");
  });

  test("retains Opus and Sonnet weekly windows", () => {
    const { windows } = parseClaudeUsage({
      five_hour: { utilization: 10 },
      seven_day_opus: { utilization: 30 },
      seven_day_sonnet: { utilization: 25 },
    });
    const names = windows.map((w) => w.name);
    expect(names).toContain("weekly_opus");
    expect(names).toContain("weekly_sonnet");
  });

  test("returns empty for unknown payload", () => {
    const { windows } = parseClaudeUsage({ unrelated_field: true });
    expect(windows).toHaveLength(0);
  });
});

describe("Codex parser", () => {
  test("maps wham primary and secondary windows", () => {
    const windows = parseCodexUsage({
      rate_limit: {
        primary_window: {
          used_percent: 25,
          reset_at: 1783800000,
          limit_window_seconds: 18000,
        },
        secondary_window: {
          used_percent: 60,
          reset_at: 1784200000,
          limit_window_seconds: 604800,
        },
      },
    });
    expect(windows).toHaveLength(2);
    expect(windows[0]?.remainingPercent).toBe(75);
    expect(windows[0]?.windowMinutes).toBe(300);
    expect(windows[1]?.name).toBe("weekly");
  });

  test("derives remaining from used_percent", () => {
    const windows = parseCodexUsage({
      rate_limit: {
        primary_window: { used_percent: 80 },
      },
    });
    expect(windows[0]?.usedPercent).toBe(80);
    expect(windows[0]?.remainingPercent).toBe(20);
  });

  test("parses additional rate limits", () => {
    const windows = parseCodexUsage({
      rate_limit: {
        primary_window: { used_percent: 10 },
        secondary_window: { used_percent: 20 },
        additional_rate_limits: [
          { name: "gpt4o", used_percent: 50 },
          { label: "o1", used_percent: 40 },
        ],
      },
    });
    const names = windows.map((w) => w.name);
    expect(names).toContain("gpt4o");
    expect(names).toContain("o1");
  });

  test("returns empty for unrecognised payload", () => {
    const windows = parseCodexUsage({ status: "ok" });
    expect(windows).toHaveLength(0);
  });
});

describe("Z.ai parser", () => {
  test("maps token and time limits", () => {
    const { windows, plan } = parseZaiUsage({
      data: {
        planName: "Coding Plan",
        limits: [
          {
            type: "TIME_LIMIT",
            usedPercent: 10,
            unit: "hour",
            number: 5,
            nextResetTime: 1783800000000,
          },
          {
            type: "TOKENS_LIMIT",
            currentValue: 50,
            totalValue: 100,
            unit: "day",
            number: 7,
          },
        ],
      },
    });
    expect(plan).toBe("Coding Plan");
    expect(windows).toHaveLength(2);
    expect(windows[0]?.name).toBe("session");
    expect(windows[1]?.remainingPercent).toBe(50);
  });

  test("warns when identity is missing", () => {
    const { identity } = parseZaiUsage({
      data: { limits: [{ type: "TIME_LIMIT", usedPercent: 5 }] },
    });
    expect(identity.warning).toBe("Provider response did not include a stable identity field");
  });

  test("extracts account identity when present", () => {
    const { identity } = parseZaiUsage({
      data: { account_id: "zai-acc-1", limits: [{ type: "TIME_LIMIT", usedPercent: 5 }] },
    });
    expect(identity.source).toBe("account_id");
    expect(identity.hash).toBeDefined();
  });

  test("returns empty limits when data.limits is absent", () => {
    const { windows } = parseZaiUsage({ data: { planName: "Free" } });
    expect(windows).toHaveLength(0);
  });
});
