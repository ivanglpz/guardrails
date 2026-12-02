import type { Profile } from "./types.js";

export const OWN_PREFIX = "guardrails/";

export interface RuleDef {
  readonly name: string;
  readonly fix: string;
  readonly options?: (profile: Profile) => readonly unknown[];
  readonly typed?: boolean;
  readonly ignores?: (profile: Profile) => readonly string[];
  readonly probe?: string;
}

export interface EslintSpec {
  readonly id: string;
  readonly title: string;
  readonly why: string;
  readonly rules: readonly RuleDef[];
  readonly applies?: (profile: Profile) => string | null;
}

export const own = (id: string): string => `${OWN_PREFIX}${id}`;

const reactOnly = (profile: Profile): string | null => (profile.framework.name === "none" ? "no React or Next detected" : null);
const queryOnly = (profile: Profile): string | null => reactOnly(profile) ?? (profile.libraries.tanstackQuery ? null : "@tanstack/react-query not detected");

const DOMAIN_MESSAGE = "src/domain is pure: it may import only other src/domain files and node:path. Move the I/O to src/infra and call it from src/app.";
const INFRA_MESSAGE = "src/infra is the thin I/O edge: it may import src/domain but never src/app. Move the orchestration to src/app.";
const NODE_IO = "^node:(fs|fs/promises|child_process|os|process|net|http|https)$";

function boundaryOptions(profile: Profile): readonly unknown[] {
  const features = profile.paths.featuresDir === null ? [] : [{ files: "^src/(?!features/[^/]+/)", forbid: [{ source: "^src/features/[^/]+/", allowTypeImports: false, message: BOUNDARY_MESSAGE }] }];
  const layers = profile.paths.layered
    ? [
        { files: "^src/domain/", forbid: [{ source: "^src/(app|infra)/", allowTypeImports: false, message: DOMAIN_MESSAGE }, { source: NODE_IO, allowTypeImports: false, message: DOMAIN_MESSAGE }] },
        { files: "^src/infra/", forbid: [{ source: "^src/app/", allowTypeImports: false, message: INFRA_MESSAGE }] },
      ]
    : [];
  return [[...features, ...layers]];
}

const BOUNDARY_MESSAGE =
  "Import a feature only through its public entry point (`@/features/<name>`), never from its internal folders. If what you need is not exported there, add it to that entry point.";

export const ESLINT_SPECS: readonly EslintSpec[] = Object.freeze([
  {
    id: "no-comments",
    title: "No comments in code",
    why: "A comment means the name is wrong or the code does too much. Intent goes in names and types.",
    rules: [{ name: own("no-comments"), fix: "Delete the comment and rename the variable or function until it says the same, or extract a named function. Allowed: eslint directives with `-- reason`, `/// <reference`, `@ts-expect-error <reason>`.", probe: "// hi\nexport const a = 1;\n" }],
  },
  {
    id: "no-any",
    title: "No any (explicit or `as any`)",
    why: "`any` switches the type checker off for everything it touches.",
    rules: [{ name: "@typescript-eslint/no-explicit-any", fix: "Replace `any` with the real type, `unknown` plus a type guard, or a generic. Never cast through `as any`." }],
  },
  {
    id: "no-ts-ignore",
    title: "No @ts-ignore; @ts-expect-error only with a reason",
    why: "`@ts-ignore` hides errors forever, even after the code is fixed.",
    rules: [
      {
        name: "@typescript-eslint/ban-ts-comment",
        fix: "Fix the type error. If it is truly unavoidable use `// @ts-expect-error <reason of 10+ characters>`; `@ts-ignore` and `@ts-nocheck` are banned.",
        options: () => [{ "ts-ignore": true, "ts-nocheck": true, "ts-check": false, "ts-expect-error": "allow-with-description", minimumDescriptionLength: 10 }],
      },
    ],
  },
  {
    id: "no-non-null-assertion",
    title: "No non-null assertions (`!`)",
    why: "`value!` asserts what the code never checked.",
    rules: [{ name: "@typescript-eslint/no-non-null-assertion", fix: "Narrow the value (`if (value === null) return ...`) or fix the type so the value cannot be missing." }],
  },
  {
    id: "no-enum",
    title: "No enums",
    why: "Enums emit runtime code and break tree shaking.",
    rules: [{ name: own("no-enum"), fix: 'Use an `as const` array or object and derive the union type: `export const STATUSES = ["idle", "done"] as const; export type Status = (typeof STATUSES)[number];`.', probe: "export enum A { B }\n" }],
  },
  {
    id: "no-let",
    title: "No let",
    why: "`let` invites reassignment and hidden state.",
    rules: [{ name: own("no-let"), fix: "Build the value with an expression (`map`, `filter`, `reduce`, `Object.fromEntries`) or a function with early returns and bind it with `const`.", probe: "let a = 1;\nexport { a };\n" }],
  },
  {
    id: "no-console",
    title: "No console",
    why: "Stray logs leak data and hide real diagnostics.",
    rules: [{ name: "no-console", fix: "Remove the console call. Use the project logger or surface the error in the UI.", probe: "console.log(1);\n" }],
  },
  {
    id: "max-complexity",
    title: "Cyclomatic complexity at most 10",
    why: "Branchy functions are where agents introduce bugs.",
    rules: [{ name: "complexity", options: () => [10], fix: "Split the function: extract each branch into a named function, replace if/else chains with a lookup object or early returns.", probe: "export function f(a: number) {\n" + [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => `  if (a === ${n}) return ${n};`).join("\n") + "\n  return 0;\n}\n" }],
  },
  {
    id: "max-function-length",
    title: "Functions at most 40 lines",
    why: "Long functions hide multiple responsibilities.",
    rules: [{ name: "max-lines-per-function", options: () => [{ max: 40, skipBlankLines: true, skipComments: true }], fix: "Extract cohesive blocks into named module-level functions until each is under 40 lines." }],
  },
  {
    id: "no-mutation",
    title: "No mutation of state, props, arguments, arrays or objects",
    why: "Mutation makes data flow untraceable and breaks React and query-cache change detection.",
    rules: [
      { name: own("no-mutating-array-methods"), typed: true, fix: "Use the copying method: `toSorted`, `toReversed`, `toSpliced`, `with`, or spread into a new array." },
      { name: own("no-member-assignment"), fix: "Return a new value: `{ ...value, field: next }`. Only `ref.current` and `module.exports` may be assigned.", probe: "const a = { b: 1 };\na.b = 2;\n" },
      { name: own("no-delete"), fix: "Build a new object without the key: `const { [key]: _removed, ...rest } = value;`.", probe: "const a: { b?: number } = { b: 1 };\ndelete a.b;\n" },
      { name: "no-param-reassign", options: () => [{ props: true }], fix: "Do not assign to a parameter or its properties; copy it into a new local value first." },
    ],
  },
  {
    id: "readonly-by-default",
    title: "Class members readonly when never reassigned",
    why: "Readonly by default makes accidental reassignment a type error.",
    rules: [{ name: "@typescript-eslint/prefer-readonly", typed: true, fix: "Mark the private member `readonly`; it is never reassigned." }],
  },
  {
    id: "require-disable-reason",
    title: "eslint-disable needs a reason",
    why: "A bare disable is the cheapest way for an agent to silence a rule.",
    rules: [{ name: own("require-disable-reason"), fix: "Write `eslint-disable-next-line <rule> -- <why the rule cannot be satisfied here>`, or fix the code so no disable is needed.", probe: "// eslint-disable-next-line no-console\nconsole.log(1);\n" }],
  },
  {
    id: "no-default-export",
    title: "No default exports (except routes and config files)",
    why: "Named exports keep imports greppable and renames safe.",
    rules: [{ name: own("no-default-export"), ignores: (profile) => profile.paths.routeGlobs, fix: "Use a named export: `export function ProjectCard() {}` and update the importers.", probe: "export default function A() {}\n" }],
  },
  {
    id: "import-boundaries",
    title: "Layer limits: features only through their entry point; domain stays pure, infra never imports app",
    why: "Layer limits keep features independent, the domain free of I/O, and refactors local.",
    applies: (profile) => (profile.paths.featuresDir === null && !profile.paths.layered ? "no src/features and no src/domain|app|infra layers; define limits with add-rule" : null),
    rules: [{ name: own("import-boundaries"), options: boundaryOptions, fix: BOUNDARY_MESSAGE }],
  },
  {
    id: "readonly-params",
    title: "Parameters are deeply readonly",
    why: "Readonly parameter types make mutating an argument a compile error.",
    rules: [
      {
        name: "@typescript-eslint/prefer-readonly-parameter-types",
        typed: true,
        options: () => [{ ignoreInferredTypes: true, treatMethodsAsReadonly: true, allow: [{ from: "lib", name: ["RegExp", "Error"] }] }],
        fix: "Declare the parameter with a readonly type: `readonly T[]`, `Readonly<T>` or a type whose fields are all `readonly`.",
      },
    ],
  },
  {
    id: "no-floating-promises",
    title: "Promises must be awaited or handled",
    why: "A floating promise swallows its error.",
    rules: [{ name: "@typescript-eslint/no-floating-promises", typed: true, fix: "`await` the promise, return it, or handle rejection with `.catch(...)`; use `void` only for deliberate fire-and-forget." }],
  },
  {
    id: "effects-in-hooks",
    title: "Effects live only in named hooks",
    why: "Effects inside components hide the external system they sync with.",
    applies: reactOnly,
    rules: [{ name: own("effects-in-hooks"), ignores: (profile) => profile.paths.hookGlobs, fix: "Move the effect into a `use*` hook (own file or hooks folder) and call the hook.", probe: 'import { useEffect } from "react";\n' }],
  },
  {
    id: "hook-body-order",
    title: "Component and hook bodies follow one order",
    why: "One fixed order (hooks, derived values, handlers, effects, render) keeps every reader and agent consistent.",
    applies: reactOnly,
    rules: [{ name: own("hook-body-order"), fix: "Move the statement to its block: hooks, derived values and guards, handlers, effects, render." }],
  },
  {
    id: "restrict-timers",
    title: "Timers only in hooks",
    why: "A timer outside a hook has no cleanup and fires after the screen is gone.",
    applies: reactOnly,
    rules: [{ name: own("restrict-timers"), ignores: (profile) => profile.paths.hookGlobs, fix: "Move the timer into a hook with cleanup in the effect return.", probe: "setTimeout(() => 1, 1);\n" }],
  },
  {
    id: "no-manual-memoization",
    title: "No manual memoization with the React Compiler on",
    why: "The Compiler memoizes; manual wrappers only hide rule violations.",
    applies: (profile) => reactOnly(profile) ?? (profile.react.compiler ? null : "React Compiler not detected"),
    rules: [{ name: own("no-manual-memoization"), fix: "Remove `useMemo`, `useCallback` and `memo`; write the plain function or value.", probe: 'import { useMemo } from "react";\n' }],
  },
  {
    id: "query-key-constant",
    title: "Query keys start with a <NAME>_QUERY_KEY constant",
    why: "Literal keys drift between the hook and its invalidations.",
    applies: queryOnly,
    rules: [{ name: own("query-key-constant"), fix: "Export `<NAME>_QUERY_KEY` from the hook that owns the query and start the key with it.", probe: 'export const a = { queryKey: ["user"] };\n' }],
  },
  {
    id: "cache-policy-constant",
    title: "staleTime and gcTime use named constants",
    why: "Inline cache numbers cannot be audited or changed in one place.",
    applies: queryOnly,
    rules: [{ name: own("cache-policy-constant"), fix: "Use a named constant such as `USER_STALE_TIME_MS`.", probe: "export const a = { staleTime: 1000 };\n" }],
  },
]);
export function fixForRule(rule: string): string | null {
  return ESLINT_SPECS.flatMap((spec) => spec.rules).find((candidate) => candidate.name === rule)?.fix ?? null;
}
