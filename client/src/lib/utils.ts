import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Safely parse a system setting value that may be:
 * - null/undefined → returns null
 * - already an object → returns as-is
 * - a JSON string → parses and returns the object
 * - an invalid JSON string → returns null
 */
export function parseSetting<T = any>(value: any): T | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "object") return value as T;
  if (typeof value === "string") {
    try { return JSON.parse(value) as T; } catch { return null; }
  }
  return null;
}
