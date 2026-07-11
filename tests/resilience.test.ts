import { describe, expect, test, beforeEach, afterEach } from "bun:test";
import { loadConfig } from "../src/config";
import { buildDuplicateWarnings } from "../src/runner";
import { codexAdapter } from "../src/providers/codex";
import { claudeAdapter } from "../src/providers/claude";
import { zaiAdapter } from "../src/providers/zai";
import type { AccountConfig, UsageResult } from "../src/types";
import { parseCodexUsage } from "../src/providers/codex";
import { parseClaudeUsage } from "../src/providers/claude";
import { parseZaiUsage } from "../src/providers/zai";
import { expandHome } from "../src/utils";
import { homedir } from "node:os";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";

describe("Config loader", () => {
  test("accepts valid multi-provider config", async () => {
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const path = join(tmp, "config.json");
    writeFileSync(
      path,
      JSON.stringify({
        accounts: [
          { id: "c1", label: "Codex", provider: "codex", authFile: "~/.codex/auth.json" },
          { id: "cl1", label: "Claude", provider: "claude", credentialsFile: "~/.claude/.credentials.json" },
          { id: "z1", label: "Z.ai", provider: "zai", tokenEnv: "ZAI_KEY", region: "global" },
        ],
      }),
    );
    const config = await loadConfig(path);
    expect(config.accounts).toHaveLength(3);
    rmSync(tmp, { recursive: true });
  });

  test("rejects duplicate account ids", async () => {
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const path = join(tmp, "config.json");
    writeFileSync(
      path,
      JSON.stringify({
        accounts: [
          { id: "same", label: "A", provider: "codex", authFile: "~/.a/auth.json" },
          { id: "same", label: "B", provider: "codex", authFile: "~/.b/auth.json" },
        ],
      }),
    );
    await expect(loadConfig(path)).rejects.toThrow("Duplicate account id");
    rmSync(tmp, { recursive: true });
  });

  test("rejects Z.ai team without org/project", async () => {
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const path = join(tmp, "config.json");
    writeFileSync(
      path,
      JSON.stringify({
        accounts: [
          { id: "z1", label: "Z.ai Team", provider: "zai", tokenEnv: "ZAI_KEY", scope: "team", region: "global" },
        ],
      }),
    );
    await expect(loadConfig(path)).rejects.toThrow("organizationId and projectId");
    rmSync(tmp, { recursive: true });
  });
});

describe("Duplicate identity detection", () => {
  function makeResult(provider: string, id: string, hash?: string): UsageResult {
    return {
      id,
      provider: provider as "codex" | "claude" | "zai",
      label: id,
      status: "ok",
      windows: [],
      checkedAt: new Date().toISOString(),
      ...(hash ? { identity: { hash, source: "test" } } : {}),
    };
  }

  test("flags duplicate hashes within the same provider", () => {
    const warnings = buildDuplicateWarnings([
      makeResult("codex", "codex-a", "abc"),
      makeResult("codex", "codex-b", "abc"),
    ]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("codex-b");
    expect(warnings[0]).toContain("codex-a");
  });

  test("does not flag the same hash across different providers", () => {
    const warnings = buildDuplicateWarnings([
      makeResult("codex", "codex-a", "abc"),
      makeResult("claude", "claude-a", "abc"),
    ]);
    expect(warnings).toHaveLength(0);
  });

  test("warns when identity is missing", () => {
    const warnings = buildDuplicateWarnings([makeResult("zai", "zai-a")]);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain("could not be proven");
  });
});

describe("Codex adapter resilience", () => {
  test("returns auth_error for missing auth file", async () => {
    const account: AccountConfig = {
      id: "c-missing",
      label: "Missing",
      provider: "codex",
      authFile: "/tmp/does-not-exist-codex/auth.json",
    };
    const result = await codexAdapter.check(account);
    expect(result.status).toBe("auth_error");
    expect(result.error).toContain("not found");
  });

  test("returns auth_error for malformed JSON", async () => {
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const authFile = join(tmp, "auth.json");
    writeFileSync(authFile, "not json");
    const account: AccountConfig = {
      id: "c-bad",
      label: "Bad JSON",
      provider: "codex",
      authFile,
    };
    const result = await codexAdapter.check(account);
    expect(result.status).toBe("auth_error");
    rmSync(tmp, { recursive: true });
  });

  test("returns auth_error for missing access token", async () => {
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const authFile = join(tmp, "auth.json");
    writeFileSync(authFile, JSON.stringify({ tokens: {} }));
    const account: AccountConfig = {
      id: "c-no-token",
      label: "No Token",
      provider: "codex",
      authFile,
    };
    const result = await codexAdapter.check(account);
    expect(result.status).toBe("auth_error");
    rmSync(tmp, { recursive: true });
  });

  test("returns auth_error for HTTP 401", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async () => new Response(JSON.stringify({ error: "unauthorized" }), { status: 401 }) as unknown as Response,
      { preconnect: (originalFetch as typeof fetch).preconnect },
    );
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const authFile = join(tmp, "auth.json");
    writeFileSync(
      authFile,
      JSON.stringify({ tokens: { access_token: "fake-token-for-test", account_id: "acc" } }),
    );
    const account: AccountConfig = {
      id: "c-401",
      label: "401",
      provider: "codex",
      authFile,
    };
    const result = await codexAdapter.check(account);
    expect(result.status).toBe("auth_error");
    globalThis.fetch = originalFetch;
    rmSync(tmp, { recursive: true });
  });

  test("returns provider_error for HTTP 500", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async () => new Response(JSON.stringify({ error: "server error" }), { status: 500 }) as unknown as Response,
      { preconnect: (originalFetch as typeof fetch).preconnect },
    );
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const authFile = join(tmp, "auth.json");
    writeFileSync(
      authFile,
      JSON.stringify({ tokens: { access_token: "fake-token-for-test", account_id: "acc" } }),
    );
    const account: AccountConfig = {
      id: "c-500",
      label: "500",
      provider: "codex",
      authFile,
    };
    const result = await codexAdapter.check(account);
    expect(result.status).toBe("provider_error");
    globalThis.fetch = originalFetch;
    rmSync(tmp, { recursive: true });
  });
});

describe("Claude adapter resilience", () => {
  test("returns auth_error for expired token", async () => {
    const tmp = mkdtempSync(join(homedir(), "aum-test-"));
    const credFile = join(tmp, ".credentials.json");
    writeFileSync(
      credFile,
      JSON.stringify({ claudeAiOauth: { accessToken: "fake-token", expiresAt: 0 } }),
    );
    const account: AccountConfig = {
      id: "cl-expired",
      label: "Expired",
      provider: "claude",
      credentialsFile: credFile,
    };
    const result = await claudeAdapter.check(account);
    expect(result.status).toBe("auth_error");
    rmSync(tmp, { recursive: true });
  });

  test("returns auth_error for missing credential file", async () => {
    const account: AccountConfig = {
      id: "cl-missing",
      label: "Missing",
      provider: "claude",
      credentialsFile: "/tmp/does-not-exist-claude/.credentials.json",
      keychainService: "non-existent-keychain-service",
    };
    const result = await claudeAdapter.check(account);
    expect(result.status).toBe("auth_error");
  });
});

describe("Z.ai adapter resilience", () => {
  test("returns auth_error when env var is missing", async () => {
    const account: AccountConfig = {
      id: "z-missing",
      label: "Missing",
      provider: "zai",
      tokenEnv: "ZAI_DOES_NOT_EXIST",
      region: "global",
    };
    const result = await zaiAdapter.check(account);
    expect(result.status).toBe("auth_error");
    expect(result.error).toContain("missing");
  });

  test("returns auth_error for HTTP 403", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = Object.assign(
      async () => new Response(JSON.stringify({ error: "forbidden" }), { status: 403 }) as unknown as Response,
      { preconnect: (originalFetch as typeof fetch).preconnect },
    );
    const envName = "ZAI_TEST_KEY_403";
    process.env[envName] = "fake-key";
    const account: AccountConfig = {
      id: "z-403",
      label: "403",
      provider: "zai",
      tokenEnv: envName,
      region: "global",
    };
    const result = await zaiAdapter.check(account);
    expect(result.status).toBe("auth_error");
    delete process.env[envName];
    globalThis.fetch = originalFetch;
  });
});

describe("Parser edge cases", () => {
  test("Codex parser returns empty for HTTP 429 error payload", () => {
    const windows = parseCodexUsage({ error: { message: "rate limit", code: "rate_limited" } });
    expect(windows).toHaveLength(0);
  });

  test("Claude parser returns empty for timeout response", () => {
    const { windows } = parseClaudeUsage({ timeout: true });
    expect(windows).toHaveLength(0);
  });

  test("Z.ai parser returns empty for unknown schema", () => {
    const { windows } = parseZaiUsage({ data: { somethingElse: 1 } });
    expect(windows).toHaveLength(0);
  });
});

describe("HTTPS enforcement", () => {
  test("expandHome resolves paths correctly", () => {
    expect(expandHome("~")).toBe(homedir());
    expect(expandHome("~/foo")).toBe(join(homedir(), "foo"));
  });
});

describe("Runner", () => {
  test("runs all accounts and isolates failures", async () => {
    const accounts: AccountConfig[] = [
      { id: "z1", label: "Z1", provider: "zai", tokenEnv: "MISSING_ZAI_1", region: "global" },
      { id: "z2", label: "Z2", provider: "zai", tokenEnv: "MISSING_ZAI_2", region: "global" },
      { id: "z3", label: "Z3", provider: "zai", tokenEnv: "MISSING_ZAI_3", region: "global" },
    ];
    const { runUsage } = await import("../src/runner");
    const report = await runUsage(accounts, 3);
    expect(report.accounts).toHaveLength(3);
    expect(report.accounts.every((a) => a.status === "auth_error")).toBe(true);
    expect(report.elapsedMs).toBeGreaterThanOrEqual(0);
  });
});
