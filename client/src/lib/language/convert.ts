import { Converter } from "./vendor/opencc-t2cn.js";

export type Language = "zh-TW" | "zh-CN";
export const LANGUAGE_STORAGE_KEY = "piggy_language";
export const LANGUAGE_CHANGE_EVENT = "piggy-language-change";
export function isLanguage(value: unknown): value is Language {
  return value === "zh-TW" || value === "zh-CN";
}

const simplify = Converter({ from: "tw", to: "cn" });
// Preserve complete URLs/email addresses even if their canonical text contains Han.
const CANONICAL_TOKEN = /(?:https?:\/\/|www\.)[^\s<>"']+|[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi;
const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

/** Presentation only. Never apply to React state, API payloads or input values. */
export function convertDisplayText(source: string, language: Language): string {
  if (language === "zh-TW" || !HAN.test(source)) return source;
  let start = 0;
  let output = "";
  for (const match of Array.from(source.matchAll(CANONICAL_TOKEN))) {
    output += simplify(source.slice(start, match.index)) + match[0];
    start = match.index! + match[0].length;
  }
  return output + simplify(source.slice(start));
}
