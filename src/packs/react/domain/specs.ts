import { own } from "../../js-ts/domain/catalog-specs.js";
import type { EslintSpec } from "../../js-ts/domain/catalog-specs.js";
import { hookGlobsOf } from "../../js-ts/domain/data.js";
import { reactOf } from "./data.js";

const hooksPlugin = (profile: Parameters<typeof reactOf>[0]): string | null => (reactOf(profile).hooksPlugin === true ? null : "eslint-plugin-react-hooks not detected");
const hooksSetState = (profile: Parameters<typeof reactOf>[0]): string | null => (reactOf(profile).hooksSetState === true ? null : "eslint-plugin-react-hooks 6+ not detected");

const queryOnly = (profile: Parameters<typeof reactOf>[0]): string | null => (reactOf(profile).tanstackQuery ? null : "@tanstack/react-query not detected");

export const REACT_SPECS: readonly EslintSpec[] = Object.freeze([
  {
    id: "rules-of-hooks",
    title: "Hooks are called unconditionally at the top level of components and hooks",
    why: "A hook behind a condition, loop or nested function changes call order between renders and corrupts state.",
    rules: [{ name: own("rules-of-hooks"), fix: "Move the hook call to the top level of the component or custom hook, before any early return; put the condition inside the hook or in the returned value.", probe: 'export function A({ on }: { on: boolean }) {\n  if (on) useThing();\n  return null;\n}\n' }],
  },
  {
    id: "effects-in-hooks",
    title: "Effects live only in named hooks",
    why: "Effects inside components hide the external system they sync with.",
    rules: [{ name: own("effects-in-hooks"), ignores: hookGlobsOf, fix: "Move the effect into a `use*` hook (own file or hooks folder) and call the hook.", probe: 'import { useEffect } from "react";\n' }],
  },
  {
    id: "hook-body-order",
    title: "Component and hook bodies follow one order",
    why: "One fixed order (hooks, derived values, handlers, effects, render) keeps every reader and agent consistent.",
    rules: [{ name: own("hook-body-order"), fix: "Move the statement to its block: hooks, derived values and guards, handlers, effects, render." }],
  },
  {
    id: "no-state-mutation",
    title: "State and props are never mutated",
    why: "React compares by reference: a mutated state array or object does not re-render and breaks memoization.",
    rules: [{ name: own("no-state-mutation"), fix: "Create a new value and pass it to the setter: `setItems([...items, item])`, `setUser({ ...user, name })`.", probe: 'declare function useState<T>(v: T): [T, (v: T) => void];\nexport function A() {\n  const [items] = useState<number[]>([]);\n  items.push(1);\n  return null;\n}\n' }],
  },
  {
    id: "pure-components",
    title: "Components are pure during render",
    why: "Render must return the same output for the same inputs; clocks, randomness, network and browser globals belong in hooks and handlers.",
    rules: [{ name: own("pure-components"), fix: "Move the impure call into a hook or event handler, or pass the value in as a prop or state.", probe: "export function A() {\n  const id = Math.random();\n  return id;\n}\n" }],
  },
  {
    id: "restrict-timers",
    title: "Timers only in hooks",
    why: "A timer outside a hook has no cleanup and fires after the screen is gone.",
    rules: [{ name: own("restrict-timers"), ignores: hookGlobsOf, fix: "Move the timer into a hook with cleanup in the effect return.", probe: "setTimeout(() => 1, 1);\n" }],
  },
  {
    id: "no-manual-memoization",
    title: "No manual memoization with the React Compiler on",
    why: "The Compiler memoizes; manual wrappers only hide rule violations.",
    applies: (profile) => (reactOf(profile).compiler ? null : "React Compiler not detected"),
    rules: [{ name: own("no-manual-memoization"), fix: "Remove `useMemo`, `useCallback` and `memo`; write the plain function or value.", probe: 'import { useMemo } from "react";\n' }],
  },
  {
    id: "react-hooks-exhaustive-deps",
    title: "Effect and callback dependencies are complete (react-hooks/exhaustive-deps, ratcheted)",
    why: "A missing dependency reads stale values; guardrails owns the rule so the project config cannot silently lower it and the ratchet moves it to error at 0.",
    applies: hooksPlugin,
    rules: [{ name: "react-hooks/exhaustive-deps", fix: "Add the missing dependency to the array, or move the value inside the effect or out of the component so it is not a dependency." }],
  },
  {
    id: "react-hooks-set-state-in-effect",
    title: "No synchronous setState inside effects (react-hooks/set-state-in-effect, ratcheted)",
    why: "setState in an effect renders twice; derive the value during render or set it in the event handler.",
    applies: hooksSetState,
    rules: [{ name: "react-hooks/set-state-in-effect", fix: "Compute the value during render, or move the setState to the event handler that causes the change." }],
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
