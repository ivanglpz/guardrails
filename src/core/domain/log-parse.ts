import { isRecord, parseStrictJson } from "./json.js";
import type { Actionable } from "./pr-loop.js";

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*[A-Za-z]`, "g");
const PREFIX = /^(?:[^\t\n]*\t[^\t\n]*\t)?\d{4}-\d\d-\d\dT[\d:.]+Z ?/;
const WORKSPACE = /^.*?\/work\/[^/]+\/[^/]+\//;
const TSC_PAREN = /^(.+?)\((\d+),\d+\): error (TS\d+): (.+)$/;
const TSC_COLON = /^(.+?):(\d+):\d+ - error (TS\d+): (.+)$/;
const ESLINT_FILE = /^(?:\/|\.\/|[A-Za-z]:)?[^\s].*\.(?:[cm]?[jt]sx?)$/;
const ESLINT_ROW = /^\s+(\d+):\d+\s+(error|warning)\s+(.*?)\s{2,}(\S+)\s*$/;
const VITEST_FAIL = /^\s*FAIL\s+(\S+)\s+>\s+(.+?)\s*$/;
const JEST_FILE = /^\s*FAIL\s+(\S+)\s*$/;
const JEST_CASE = /^\s*●\s+(.+?)\s*$/;
const LOCATION = /(?:❯\s+|\()?(\S+?\.(?:[cm]?[jt]sx?)):(\d+):\d+\)?\s*$/;
const TEST_FIX = "Read the assertion: fix the code if the behaviour is wrong, or the test if its expectation is outdated. CI reruns it; run it locally only when asked.";
const TSC_FIX = "Fix the type error at this location; do not use any, @ts-ignore or casts to silence it.";
const LINT_FIX = "Change the code as the rule message says; never add eslint-disable or lower the rule.";

export const relativePath = (path: string): string => path.replace(WORKSPACE, "");

export function cleanLog(raw: string): readonly string[] {
  return raw.replace(ANSI, "").split("\n").map((line) => line.replace(PREFIX, "").replace(/\r$/, ""));
}

const str = (value: unknown): string => (typeof value === "string" ? value : "");

const item = (check: string, file: string, line: number, rule: string | null, test: string | null, message: string, fix: string): Actionable => ({ check, file: relativePath(file), line, rule, test, message, fix });

function fromDiagnostics(check: string, value: unknown): readonly Actionable[] {
  const nested = isRecord(value) && isRecord(value["check"]) ? value["check"] : value;
  const list = isRecord(nested) && Array.isArray(nested["diagnostics"]) ? (nested["diagnostics"] as readonly unknown[]) : [];
  return list.filter(isRecord).map((entry) =>
    item(check, str(entry["file"]), typeof entry["line"] === "number" ? entry["line"] : 0, typeof entry["rule"] === "string" ? entry["rule"] : null, null, str(entry["message"]), str(entry["fix"])),
  );
}

function guardrailsJson(check: string, lines: readonly string[]): readonly Actionable[] {
  const source = lines.join("\n");
  const starts = [...source.matchAll(/^\{\n {2}"ok"/gm)].map((match) => match.index);
  return starts.flatMap((start) => {
    const end = source.indexOf("\n}", start);
    const parsed = end === -1 ? null : parseStrictJson(source.slice(start, end + 2));
    return parsed !== null && parsed.ok ? fromDiagnostics(check, parsed.value) : [];
  });
}

function tsc(check: string, lines: readonly string[]): readonly Actionable[] {
  return lines.flatMap((line) => {
    const match = TSC_PAREN.exec(line) ?? TSC_COLON.exec(line);
    return match === null ? [] : [item(check, match[1] ?? "", Number(match[2]), match[3] ?? null, null, match[4] ?? "", TSC_FIX)];
  });
}

interface Stylish {
  readonly file: string;
  readonly found: readonly Actionable[];
}

function eslintStylish(check: string, lines: readonly string[]): readonly Actionable[] {
  return lines.reduce<Stylish>(
    (state, line) => {
      const row = ESLINT_ROW.exec(line);
      if (row !== null && state.file !== "") return { file: state.file, found: [...state.found, item(check, state.file, Number(row[1]), row[4] ?? null, null, row[3] ?? "", LINT_FIX)] };
      return ESLINT_FILE.test(line) && !line.startsWith(" ") ? { file: line.trim(), found: state.found } : state;
    },
    { file: "", found: [] },
  ).found;
}

function windowAfter(lines: readonly string[], index: number): readonly string[] {
  const rest = lines.slice(index + 1, index + 30);
  const stop = rest.findIndex((line) => VITEST_FAIL.test(line) || JEST_CASE.test(line));
  return stop === -1 ? rest : rest.slice(0, stop);
}

function messageIn(window: readonly string[], fallback: string): string {
  return window.map((line) => line.trim()).find((line) => /Error|expected|received/i.test(line)) ?? fallback;
}

function locationIn(window: readonly string[], file: string): { readonly file: string; readonly line: number } {
  const found = window.flatMap((line) => {
    const match = LOCATION.exec(line);
    return match === null || (match[1] ?? "").includes("node_modules") ? [] : [{ file: match[1] ?? file, line: Number(match[2]) }];
  })[0];
  return found ?? { file, line: 0 };
}

function vitest(check: string, lines: readonly string[]): readonly Actionable[] {
  return lines.flatMap((line, index) => {
    const match = VITEST_FAIL.exec(line);
    if (match === null) return [];
    const window = windowAfter(lines, index);
    const where = locationIn(window, match[1] ?? "");
    return [item(check, where.file, where.line, null, match[2] ?? "", messageIn(window, match[2] ?? "test failed"), TEST_FIX)];
  });
}

function jest(check: string, lines: readonly string[]): readonly Actionable[] {
  return lines.flatMap((line, index) => {
    const match = JEST_CASE.exec(line);
    if (match === null || /Test suite failed to run/.test(line)) return [];
    const file = lines.slice(0, index).findLast((earlier) => JEST_FILE.test(earlier));
    const base = file === undefined ? "" : (JEST_FILE.exec(file)?.[1] ?? "");
    const window = windowAfter(lines, index);
    const where = locationIn(window, base);
    return [item(check, where.file, where.line, null, match[1] ?? "", messageIn(window, match[1] ?? "test failed"), TEST_FIX)];
  });
}

function tail(check: string, lines: readonly string[]): readonly Actionable[] {
  const errors = lines.filter((line) => line.includes("##[error]")).map((line) => line.replace("##[error]", "").trim());
  const message = (errors.length > 0 ? errors : lines.filter((line) => line.trim() !== "").slice(-8)).join(" | ");
  return [item(check, "", 0, null, null, message === "" ? "the check failed without output" : message, "Open the check URL, find the failing command and fix its cause; reproduce it with the matching package script.")];
}

const keyOf = (entry: Actionable): string => `${entry.file}:${String(entry.line)}:${entry.rule ?? ""}:${entry.test ?? ""}`;

export function parseLog(check: string, raw: string): readonly Actionable[] {
  const lines = cleanLog(raw);
  const parsers = [guardrailsJson, tsc, eslintStylish, vitest, jest];
  const found = parsers.flatMap((parse) => parse(check, lines));
  const unique = found.filter((entry, index) => found.findIndex((other) => keyOf(other) === keyOf(entry)) === index);
  return unique.length > 0 ? unique : tail(check, lines);
}
