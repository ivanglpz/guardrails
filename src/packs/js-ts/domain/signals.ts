import type { Signal } from "../../../core/domain/learn.js";

export const JS_TS_SIGNALS: readonly Signal[] = [
  { pattern: "\\bany\\b|as any", constraint: "no-any" },
  { pattern: "non-null|null assertion|cannot read propert|undefined is not|of undefined|of null", constraint: "no-non-null-assertion" },
  { pattern: "floating promise|unhandled (promise|rejection)|missing await|forgot to await|\\bawait\\b", constraint: "no-floating-promises" },
  { pattern: "mutat|in place|side effect", constraint: "no-mutation" },
  { pattern: "console\\.(log|error)|leftover log|debug log", constraint: "no-console" },
  { pattern: "ts-ignore|ts-expect-error|suppress", constraint: "no-ts-ignore" },
  { pattern: "type error|TS\\d{4}|typecheck|tsc", constraint: "ts-strict-max" },
  { pattern: "circular|cyclic|import cycle|layer|boundar", constraint: "import-boundaries" },
  { pattern: "default export", constraint: "no-default-export" },
  { pattern: "too long|too complex|split (this|the) function|refactor.*function", constraint: "max-function-length" },
  { pattern: "eslint-disable", constraint: "require-disable-reason" },
  { pattern: "\\benum\\b", constraint: "no-enum" },
];
