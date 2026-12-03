import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

const PUBLIC_AUTH_ACTIONS = new Set([
  "src/app/auth/actions.ts:loginAction",
  "src/app/auth/actions.ts:signupAction",
  "src/app/auth/actions.ts:logoutAction",
  "src/app/auth/actions.ts:requestPasswordResetAction",
]);

function collectTsFiles(dir: string): string[] {
  const entries = readdirSync(dir);
  const files: string[] = [];
  for (const entry of entries) {
    if (entry === "__tests__" || entry === "node_modules") continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (entry.endsWith(".ts") || entry.endsWith(".tsx")) {
      files.push(full);
    }
  }
  return files;
}

describe("CI Security Gate: Every Server Action enforces requireAuth() (Audit §2.4 & Appendix A 2.2)", () => {
  it("verifies all exported async functions in 'use server' files invoke requireAuth()", () => {
    const projectRoot = process.cwd();
    const srcDir = join(projectRoot, "src");
    const allFiles = collectTsFiles(srcDir);

    const serverActionFiles = allFiles.filter((filePath) => {
      const content = readFileSync(filePath, "utf8").trimStart();
      return (
        content.startsWith('"use server"') || content.startsWith("'use server'")
      );
    });

    expect(serverActionFiles.length).toBeGreaterThanOrEqual(4);

    for (const filePath of serverActionFiles) {
      const relPath = relative(projectRoot, filePath).replace(/\\/g, "/");
      const source = readFileSync(filePath, "utf8");
      const exportMatches = [
        ...source.matchAll(/export\s+async\s+function\s+([A-Za-z0-9_]+)\s*\(/g),
      ];

      expect(
        exportMatches.length,
        `${relPath} is marked "use server" so it must export at least one async Server Action`,
      ).toBeGreaterThan(0);

      for (let i = 0; i < exportMatches.length; i += 1) {
        const match = exportMatches[i]!;
        const fnName = match[1]!;
        const key = `${relPath}:${fnName}`;
        if (PUBLIC_AUTH_ACTIONS.has(key)) {
          continue;
        }

        const startIdx = match.index ?? 0;
        const nextIdx =
          i + 1 < exportMatches.length
            ? (exportMatches[i + 1]!.index ?? source.length)
            : source.length;
        const fnBody = source.slice(startIdx, nextIdx);

        expect(
          /\brequireAuth\s*\(/.test(fnBody),
          `Server Action "${key}" MUST call requireAuth() before accessing data`,
        ).toBe(true);
      }
    }
  });
});

