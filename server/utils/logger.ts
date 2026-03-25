/**
 * Structured logger utility.
 * In production, outputs JSON-formatted logs for easier parsing.
 * In development, outputs human-readable colored logs.
 */

const isDev = process.env.NODE_ENV !== "production";

type LogLevel = "info" | "warn" | "error" | "debug";

function formatMessage(level: LogLevel, tag: string, message: string, meta?: unknown): string {
  if (isDev) {
    const prefix = {
      info: "\x1b[36m[INFO]\x1b[0m",
      warn: "\x1b[33m[WARN]\x1b[0m",
      error: "\x1b[31m[ERROR]\x1b[0m",
      debug: "\x1b[90m[DEBUG]\x1b[0m",
    }[level];
    const metaStr = meta !== undefined ? ` ${JSON.stringify(meta)}` : "";
    return `${prefix} [${tag}] ${message}${metaStr}`;
  }
  // Production: structured JSON
  return JSON.stringify({
    level,
    tag,
    message,
    ...(meta !== undefined ? { meta } : {}),
    ts: new Date().toISOString(),
  });
}

export const logger = {
  info(tag: string, message: string, meta?: unknown) {
    console.log(formatMessage("info", tag, message, meta));
  },
  warn(tag: string, message: string, meta?: unknown) {
    console.warn(formatMessage("warn", tag, message, meta));
  },
  error(tag: string, message: string, meta?: unknown) {
    console.error(formatMessage("error", tag, message, meta));
  },
  debug(tag: string, message: string, meta?: unknown) {
    if (isDev) {
      console.log(formatMessage("debug", tag, message, meta));
    }
  },
};
