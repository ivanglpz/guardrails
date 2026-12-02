# guardrails: plan

CLI para agentes de IA. Convierte los errores repetidos de un agente en checks deterministas (lint, tipos, hooks, CI) en vez de prosa. Base: la charla "All Code Is Slop (Except Mine)". Next/React/TS primero.

## Objetivo (aclaración de Ivan, prioridad)

El entorno detecta los errores, no la IA. La IA genera, el entorno valida y responde "arregla esto" (archivo, línea, regla, cómo) o "todo bien". Debe ser un entorno más fuerte que el de pixel-kit. Prioridad: análisis estático (ESLint/TS) sobre cualquier prosa.

Estado objetivo: todas las restricciones en `error` con 0 violaciones. Camino: `apply` instala la regla en `warn` si el repo ya la viola, reporta las violaciones, y la sube a `error` solo cuando llega a 0 (automático en el mismo `apply` si ya hay 0; si no, `add-rule <nombre> --promote`).

Capas de aplicación, de la más cercana al agente a la más lejana:

1. hook de Claude (PostToolUse): lint + typecheck tras cada edición, devuelve el error accionable al agente.
2. pre-commit: eslint en lo staged + typecheck.
3. commit-msg: Conventional Commits.
4. CI bloqueante: install, exact-deps, lint, typecheck, test, build y `guardrails check --json`.
5. GitHub: la rama base no se toca directo (ver sección GitHub).

## Principios

- El usuario es una IA: todo comando acepta `--json`, nunca pregunta, nunca borra ni pisa archivos ajenos.
- Salida estable: `{ ok, command, ...datos }` o `{ ok:false, error:{ code, message, file?, rule?, fix } }`.
- Comando `check`: corre todo (eslint, tsc, exact-deps, eslint-disable sin razón) y devuelve `diagnostics[]` con `file, line, column, tool, rule, message, fix`; exit 0 = todo bien, 1 = arregla esto. Es el paso "validar" del loop generar-validar de la IA.
- Exit codes: 0 ok, 1 hallazgos (brechas, violaciones), 2 uso incorrecto, 3 precondición/conflicto/dependencia faltante, 4 verificación fallida tras instalar.
- Cero dependencias en runtime. Solo `node:*`.
- No instala paquetes ni usa red: si falta una dependencia, la reporta con el comando exacto.

## Estructura

```
src/cli.ts              parseo de argumentos y despacho
src/output.ts, errors.ts  emisión JSON/humano, errores tipados, exit codes
src/lib/                fs seguro (no pisa), json, exec, eslint (runner), assets
src/profile/            detect -> Profile (.guardrails/profile.json)
src/catalog/            una restricción por entrada + orden por capa
src/commands/           detect plan apply add-rule audit check agents-md
catalog-assets/         reglas ESLint (copiadas del kit o nuevas) + test por regla,
                        .githooks, check-exact-deps, hook de Claude, config.mjs
```

Reglas en `eslint/guardrails/` (plugin `guardrails`, niveles en `rules.json`, un único `config.mjs` importado una vez en `eslint.config.*`). Cada regla propia viaja con `rules/<id>.test.mjs` (RuleTester + node:test, sin dependencias).

## Catálogo inicial (todas error, 0 violaciones)

| id | capa | cómo se verifica |
| --- | --- | --- |
| ts-strict-max | tipos | tsconfig: strict, noUncheckedIndexedAccess, exactOptionalPropertyTypes, noImplicitOverride (+ noImplicitReturns, noFallthroughCasesInSwitch) |
| no-comments | lint | regla propia (kit) |
| no-any | lint | `@typescript-eslint/no-explicit-any` (cubre `as any`) |
| no-ts-ignore | lint | `@typescript-eslint/ban-ts-comment`: solo `@ts-expect-error` con razón |
| no-non-null-assertion | lint | `@typescript-eslint/no-non-null-assertion` |
| no-enum | lint | regla propia |
| no-console | lint | core `no-console` |
| max-complexity, max-function-length | lint | core `complexity` (10), `max-lines-per-function` (40) |
| no-mutation | lint | reglas propias: `no-mutating-array-methods` (kit, tipada), `no-member-assignment` (props, argumentos, objetos), `no-delete`; core `no-param-reassign` con props |
| readonly-by-default | lint | `@typescript-eslint/prefer-readonly` (tipada). `prefer-readonly-parameter-types` queda fuera de la v1: es demasiado ruidosa para subirla a error con 0 violaciones |
| require-disable-reason | lint | regla propia (kit) |
| unused-disable-directives | lint | `reportUnusedDisableDirectives: error` |
| no-default-export | lint | regla propia (kit), excepto rutas y configs |
| import-boundaries | lint | regla propia (kit), capas por `src/features` |
| no-floating-promises | lint (tipos) | typescript-eslint |
| React/Next: effects-in-hooks, hook-body-order, restrict-timers, no-manual-memoization, query-key-constant, cache-policy-constant | lint | reglas del kit, según stack |
| pkg-scripts, exact-deps | api | scripts `lint`/`typecheck`, `check-exact-deps.mjs` |
| claude-lint-on-edit | hook Claude | lint + typecheck tras cada edición |
| claude-deny-bypass | hook Claude | deny de `--no-verify`, force push, cambiar hooksPath |
| git-pre-commit, git-commit-msg | hooks git | kit |
| ci-workflow | CI | workflow bloqueante |

## GitHub CI/CD (ampliación de Ivan: la app no se puede romper)

| id | qué instala | verificación |
| --- | --- | --- |
| ci-workflow | workflow bloqueante en cada PR: install, exact-deps, lint, typecheck, test, build y `guardrails check --json`; sin `\|\| true`, sin `continue-on-error` | archivo presente, sin escapes, pasos presentes |
| branch-protection | ruleset de la rama base con `gh api`: PR obligatorio, checks requeridos, rama al día (strict), sin force-push, sin borrar, sin bypass. `apply branch-protection` solo genera el script `.guardrails/github/branch-protection.sh` y el comando exacto; ejecutarlo exige `--execute` y no se ejecuta contra ningún repo real sin que Ivan lo pida | script con sintaxis válida (`sh -n`); `audit` comprueba la protección real |
| auto-merge | workflow que activa `gh pr merge --auto --squash` en PRs no draft; solo mergea con todos los checks requeridos en verde (lo garantiza el ruleset) | archivo presente |
| rollback | `rollback.yml` (workflow_dispatch con sha: `git revert` + PR) y `post-merge-smoke.yml` (push a la base: lint, typecheck, test, build; si falla abre un issue con el comando de revert) | archivos presentes |
| dependabot | `.github/dependabot.yml` (npm + github-actions, semanal): sus PRs pasan por el mismo CI | archivo presente |
| codeowners, pr-template | `.github/CODEOWNERS` (dueño por `--owner`, error si no se conoce) y `.github/pull_request_template.md` con checklist generada | archivos presentes |

Regla para el agente (AGENTS.md): siempre rama `type/kebab` + PR, nunca push a la base; `claude-deny-bypass` lo refuerza denegando `git push` a la base y a `--force`. `audit` consulta `gh api` (rulesets y branch protection) y reporta `protection: active | missing | unknown (sin remoto/gh)`; sin remoto no falla, informa.

## Orden de trabajo (una rama type/kebab por paso, apiladas, commit por paso)

1. chore/scaffold: hecho.
2. feat/core-output: hecho.
3. feat/detect-command: hecho.
4. feat/catalog-and-plan (hecho): infraestructura ESLint (plugin, rules.json, config.mjs, wiring), catálogo y `plan`.
5. feat/apply-command (hecho): `apply` con verificación por sonda y violaciones existentes.
6. feat/check-command (hecho): `check` con diagnostics accionables y hook de Claude con lint+typecheck.
7. feat/github-layer (hecho): ci completo, auto-merge, rollback, dependabot, CODEOWNERS, plantilla de PR, script de branch-protection (sin ejecutar).
8. feat/add-rule-command (hecho): esqueleto de regla + test + violaciones; `--promote`.
9. feat/audit-command (hecho): métricas + protección de rama.
10. docs/agents-md (hecho): AGENTS.md generado (detect, plan, apply, check, audit), README.

Verificación: `pnpm typecheck` y `pnpm lint`. Tests Vitest de lógica pura escritos, no ejecutados salvo petición. Los tests de reglas (`*.test.mjs`) se generan en el repo destino y los corre `add-rule`/`check`, no yo.
PR contra main: solo cuando Ivan lo pida (no hay remoto).

## Ecosistemas: núcleo agnóstico + packs (feat/ecosystem-packs)

El núcleo (detect, plan, apply, check, audit, add-rule, self-check, agents-md) orquesta packs y no sabe de ESLint, npm ni TypeScript.

```
src/core/domain   puro: Result, errores, Pack, Constraint, RepoProfile, resolución de packs, informes, renderers genéricos
src/core/infra    bordes: fs (lecturas memoizadas), exec, gh, git, hooks, assets
src/core/app      comandos y orquestación; NUNCA importa src/packs (el registro se inyecta desde cli.ts)
src/packs/<id>/   domain (puro), infra, app + index.ts con el Pack
src/packs/index.ts registro de packs
```

Interfaz `Pack<P>`: `id`, `extends`, `probe` (qué archivos lee el núcleo), `detect(facts) -> { confidence, evidence }`, `profile(facts) -> P`, `constraints` (catálogo propio), `tools` (linter, typecheck, formatter, test), `analyze` (corre las herramientas y devuelve diagnósticos y métricas), `ci` (pasos y gates), `hooks` (pre-commit, hook de edición de Claude). El perfil guarda `packs` activos con confianza y evidencia, y un perfil por pack.

Packs (se apilan): `js-ts` (base), `node`, `react`, `react-native` (+ Expo), `nextjs` (Pages y App Router). `detect` puede activar varios (next + react + js-ts). Reglas reutilizadas del kit y de pixel-kit (`env-only-in-config`, `no-module-cache`); reglas nuevas con test.

Límites verificados por `guardrails/import-boundaries` con `.guardrails/layers.json`: core no importa packs, cada pack solo core y su base, domain sin I/O.

Pack de otro lenguaje (Python, Go): documentado en AGENTS.md, no implementado.
