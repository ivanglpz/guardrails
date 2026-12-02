# guardrails: plan

CLI para agentes de IA. Convierte los errores repetidos de un agente en checks deterministas (lint, tipos, hooks, CI) en vez de prosa. Base: la charla "All Code Is Slop (Except Mine)". Next/React/TS primero.

## Principios

- El usuario es una IA: todo comando acepta `--json`, nunca pregunta, nunca borra ni pisa archivos ajenos.
- Salida estable: `{ ok, command, ...datos }` o `{ ok:false, error:{ code, message, file?, rule?, fix } }`.
- Exit codes: 0 ok, 1 hallazgos (brechas, violaciones), 2 uso incorrecto, 3 precondición/conflicto/dependencia faltante, 4 verificación fallida tras instalar.
- Cero dependencias en runtime. Solo `node:*`.
- No instala paquetes ni usa red: si falta una dependencia, la reporta con el comando exacto.

## Estructura

```
src/cli.ts              parseo de argumentos y despacho
src/output.ts           emisión JSON/humano, errores tipados, exit codes
src/types.ts            Profile, Constraint, Change, Verification
src/lib/                fs seguro (no pisa), pm, json, exec, eslint (runner)
src/profile/detect.ts   lee el repo -> Profile (.guardrails/profile.json)
src/catalog/            una restricción por archivo + index (orden y lookup)
src/commands/           detect plan apply add-rule audit
src/agents-md.ts        genera AGENTS.md (flujo detect, plan, apply, audit)
catalog-assets/         archivos reutilizados de ~/Desktop/me/claude-kit/template
                        (reglas ESLint kit, .githooks, check-exact-deps, lint-on-edit)
```

Las reglas se instalan en `eslint/guardrails/` (plugin `guardrails`) y sus niveles viven en `eslint/guardrails/rules.json`. Un único fragmento `eslint/guardrails/config.mjs` lee ese JSON y se importa una vez en `eslint.config.*`.

## Catálogo inicial

| id | capa | origen |
| --- | --- | --- |
| pkg-scripts | api | scripts `lint` y `typecheck` |
| ts-strict | tipos | tsconfig strict |
| unused-disable-directives | lint | `reportUnusedDisableDirectives: error` |
| require-disable-reason | lint | kit |
| no-default-export | lint | kit |
| no-mutating-array-methods | lint | kit |
| no-comments | lint | kit (opinionado) |
| effects-in-hooks, hook-body-order, restrict-timers | lint (React) | kit |
| no-manual-memoization | lint (React Compiler) | kit |
| query-key-constant, cache-policy-constant | lint (TanStack Query) | kit |
| ts-eslint-strict | lint (tipos) | no-explicit-any, no-floating-promises |
| exact-deps | api/CI | scripts/check-exact-deps.mjs |
| git-pre-commit, git-commit-msg | hooks git | kit |
| ci-workflow | CI | kit |
| claude-lint-on-edit | hook Claude | kit |
| claude-deny-bypass | hook Claude | permisos deny (`--no-verify`, force push) |

## Orden de trabajo (una rama type/kebab por paso, apiladas, commit por paso)

1. chore/scaffold: package.json, tsconfig, eslint, vitest, este plan.
2. feat/core-output: tipos, salida, exit codes, parser de args.
3. feat/detect-command: detect y perfil.
4. feat/catalog-and-plan: catálogo base (assets reutilizados) y `plan`.
5. feat/apply-command: `apply` con verificación.
6. feat/add-rule-command: esqueleto de regla + test + violaciones; `--promote`.
7. feat/audit-command: métricas.
8. docs/agents-md: AGENTS.md generado, README.

Verificación: `pnpm typecheck` y `pnpm lint`. Tests Vitest de lógica pura escritos, no ejecutados salvo petición.
PR contra main: solo cuando Ivan lo pida (no hay remoto).
