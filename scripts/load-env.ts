import fs from "node:fs";
import path from "node:path";

const ENV_FILES = [".env.local", ".env"] as const;

/**
 * Loads local environment variables for standalone Node CLI scripts
 * without overriding variables already supplied by the shell/CI.
 * Mirrors Next.js precedence (.env.local before .env).
 */
export function loadLocalEnv(cwd: string = process.cwd()): void {
  for (const filename of ENV_FILES) {
    const filePath = path.join(cwd, filename);
    if (!fs.existsSync(filePath)) {
      continue;
    }

    const content = fs.readFileSync(filePath, "utf8");
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith("#")) {
        continue;
      }

      const eqIndex = line.indexOf("=");
      if (eqIndex <= 0) {
        continue;
      }

      const key = line.slice(0, eqIndex).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
        continue;
      }

      if (process.env[key] !== undefined) {
        continue;
      }

      let value = line.slice(eqIndex + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }

      process.env[key] = value;
    }
  }
}
