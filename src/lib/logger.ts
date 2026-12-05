/**
 * src/lib/logger.ts
 *
 * Lightweight structured logger. Writes JSON-line entries to logs/app.log
 * and also prints to stdout so Next.js captures them in the terminal.
 *
 * Usage (server-side only):
 *   import { logger } from "@/lib/logger";
 *   logger.info("login_success", { email: "admin@kbss.ac.ke", ip: "127.0.0.1" });
 *   logger.warn("login_failed",  { email: "bad@test.com", ip: "10.0.0.1" });
 *   logger.error("db_error",     { message: "Connection refused" });
 */
import fs from "fs";
import path from "path";

const LOG_DIR = path.join(process.cwd(), "logs");
const LOG_FILE = path.join(LOG_DIR, "app.log");

function write(level: "info" | "warn" | "error", event: string, meta: Record<string, unknown>) {
  const entry = JSON.stringify({ ts: new Date().toISOString(), level, event, ...meta });

  // Print to stdout (visible in terminal / production logs)
  if (level === "error") {
    console.error(entry);
  } else if (level === "warn") {
    console.warn(entry);
  } else {
    console.log(entry);
  }

  // Append to log file (non-blocking — if it fails, don't crash the request)
  try {
    if (!fs.existsSync(LOG_DIR)) {
      fs.mkdirSync(LOG_DIR, { recursive: true });
    }
    fs.appendFileSync(LOG_FILE, entry + "\n", "utf8");
  } catch {
    // Swallow — logging failure must never break the app
  }
}

export const logger = {
  info:  (event: string, meta: Record<string, unknown> = {}) => write("info",  event, meta),
  warn:  (event: string, meta: Record<string, unknown> = {}) => write("warn",  event, meta),
  error: (event: string, meta: Record<string, unknown> = {}) => write("error", event, meta),
};
