# guardrails

CLI que una IA corre para montar en un proyecto un entorno restrictivo que valida su código: la IA genera, y el entorno responde "arregla esto" (con archivo, línea, regla y cómo arreglarlo) o "todo bien".

## El problema y la idea

Un agente repite los mismos errores: un `any`, un comentario que explica código confuso, un estado mutado, un import que cruza capas. La salida habitual es escribir más prosa (un `CLAUDE.md` más largo) y esperar que la siga. La prosa no falla cuando se ignora; un check sí.

La idea viene de la charla *All Code Is Slop (Except Mine)* de Lauren Tan: cada error repetido se convierte en un check determinista, con un mensaje que dice cómo arreglarlo. El agente no juzga su propio código; lo juzgan ESLint, `tsc`, los hooks y el CI. Así el agente puede trabajar rápido y sin supervisión, porque el entorno atrapa lo malo.

## Uso en 3 comandos

Requiere Node 22 o superior. Sin instalar nada:

```sh
npx @whil/guardrails init --owner @tu-usuario
```

Para que el CI y los hooks usen el comando `guardrails`, añádelo al proyecto como devDependency:

```sh
pnpm add -D --save-exact @whil/guardrails
```

Dentro del proyecto de destino (los paquetes `eslint`, `typescript-eslint` y `typescript` ya deben estar instalados):

```sh
guardrails init --owner @tu-usuario
guardrails check
```

`init` detecta el proyecto, activa los packs que correspondan, instala el set más fuerte y termina con los pasos siguientes para la IA. Salida real sobre un repo de prueba con código heredado:

```
packs: js-ts
installed 30 constraints (1 already there, 1 not applicable)
  blocked: tests: tests needs: @vitest/coverage-v8 (vitest runner with coverage)
debt: 6 violations in 6 rules at warn; errors: 0
backups of edited files: .guardrails/backup/package.json, .guardrails/backup/tsconfig.json
next:
  1. install the missing packages, then run `guardrails init` again: pnpm add -D --save-exact @vitest/coverage-v8
  2. tests: Run `pnpm add -D --save-exact @vitest/coverage-v8`, then `guardrails apply tests` again.
  3. pay down debt, biggest first: @typescript-eslint/no-explicit-any (1), @typescript-eslint/no-non-null-assertion (1), ...
  4. commit the result on a branch `type/kebab-case`, open a PR, and run `guardrails check --json` after every change
  5. apply the repo ruleset when the owner agrees: `sh .guardrails/github/branch-protection.sh` (init never runs it)
```

Y `check` sobre ese repo (las reglas con violaciones previas quedan en `warn` dentro de un baseline):

```
src/total.ts:1:1 warn [guardrails/no-comments] Comments are forbidden: ...
src/total.ts:3:3 warn [guardrails/no-let] `let` invites reassignment. ...
src/total.ts:7:31 warn [@typescript-eslint/no-explicit-any] Unexpected any. ...
deuda dentro del baseline: 6 avisos; no pueden aumentar
```

Si el agente añade una violación nueva, el `check` falla (exit 1) con un diagnóstico accionable:

```json
{
  "file": "eslint/guardrails/rules.json",
  "tool": "ratchet",
  "rule": "ratchet/guardrails/no-let",
  "message": "guardrails/no-let has 2 violations, the baseline allows 1. Violations of a rule at warn can only go down.",
  "severity": "error",
  "fix": "Fix the new guardrails/no-let violations listed above (they are the warnings for this rule). When the count reaches 0 the rule is promoted to error by itself."
}
```

## El flujo de la IA

1. **Generar** el cambio en una rama `type/kebab-case`.
2. **Check local**: `guardrails check --json` después de cada cambio, hasta que `verdict` sea `clean` (o `debt`: solo quedan avisos dentro del baseline). Antes de eso, el hook de Claude ya corre lint y typecheck tras cada edición.
3. **Push** y PR contra `main`. El CI corre lint, typecheck, tests y `check`; el job `status` publica un comentario único y actualizable en el PR con el diagnóstico JSON, lo sube como artifact (`guardrails-diagnostics`) y marca el check requerido `status`.
4. **`guardrails pr-repair --wait --json`**: espera los checks y, si fallan, devuelve `failing[].diagnostics[]` (`check`, `file`, `line`, `rule` o `test`, `message`, `fix`) y el contador `attempts`.
5. **Reparar**, volver al check local, push, y repetir el paso 4 hasta `verdict: green`; entonces `gh pr merge --auto --squash`.
6. **Tope de 3 intentos**: si tres pushes de reparación no ponen el PR en verde, `verdict` es `escalate` (exit 3): la IA se detiene y pide ayuda a una persona con `failing[]`.

Los tests corren en el CI, no en la máquina de la IA salvo que se pida.

## Comandos

Todos aceptan `--json`, no hacen preguntas y usan los mismos códigos de salida: 0 ok, 1 hallazgos, 2 uso incorrecto, 3 precondición o dependencia faltante, 4 verificación fallida.

| Comando | Qué hace |
| --- | --- |
| `init` | Un solo paso: detecta, activa packs, instala el set más fuerte en lote, fija el baseline y escribe AGENTS.md. Idempotente. `--dry-run`, `--install`, `--owner` |
| `detect` | Lee el repo, activa packs y escribe `.guardrails/profile.json` |
| `plan` | Huecos entre el repo y el catálogo (`gap`, `installed`, `not-applicable`) |
| `apply <id>` | Instala una restricción y la verifica (`--dry-run`) |
| `check [rutas...]` | Diagnósticos con archivo, línea, regla y cómo arreglarlo; con rutas, solo esos archivos |
| `audit` | Métricas: violaciones, `eslint-disable` sin razón, reglas en warn, protección de rama (`--offline` omite GitHub) |
| `self-check` | `check` + `audit` en una sola pasada |
| `add-rule <nombre>` | Crea una regla de lint con su test a partir de una corrección |
| `learn` | Propone reglas nuevas desde el historial |
| `pr-status` | Checks fallidos del PR actual como JSON accionable (solo lectura) |
| `pr-repair` | `pr-status` más el contador de intentos; escala a los 3 |
| `agents-md` | Escribe en AGENTS.md el flujo para la IA |

## Catálogo de restricciones

`init` instala todas las que aplican. Una regla que ya tiene violaciones entra en `warn`; si está en 0 entra en `error`.

| Grupo | Restricciones | Por qué |
| --- | --- | --- |
| Comentarios | `no-comments`, `no-ts-ignore`, `require-disable-reason`, `unused-disable-directives` | Un comentario indica un nombre malo; un `disable` sin razón es la forma más barata de callar una regla |
| Tipos | `no-any`, `no-non-null-assertion`, `no-enum`, `no-floating-promises`, `readonly-params`, `ts-strict-max` (tsconfig) | `any` y `!` apagan el type checker; una promesa sin manejar traga su error; `strict` máximo convierte clases de errores en errores de compilación |
| Inmutabilidad | `no-let`, `no-mutation` (`no-delete`, `no-member-assignment`, `no-mutating-array-methods`, `no-param-reassign`), `readonly-by-default` | La mutación hace el flujo de datos intrazable |
| Capas y tamaño | `import-boundaries`, `no-default-export`, `max-complexity` (10), `max-function-length` (40), `no-console`, `exact-deps` | Los límites de capas mantienen el dominio puro; funciones largas o ramificadas son donde se cuelan los bugs; las versiones exactas hacen explícita cada actualización |
| Tests | `tests`, regla de PR, ratchet de cobertura | Ver abajo |
| Entorno del agente | `claude-check-on-edit`, `claude-deny-bypass`, `git-pre-commit`, `git-commit-msg` | El error llega en el mismo turno; el agente no puede saltar hooks, forzar push ni empujar a la rama base |

Tests: `tests` instala el runner con cobertura y su paso en el CI. En `check`, todo archivo de lógica (`.ts`, `.js` y variantes) que cambió respecto a la rama base necesita un `.test` o `.spec` al lado. Los componentes `.tsx`, los estilos, los tipos, las carpetas `app` e `infra` y los archivos `index`, `cli`, `main`, `types`, `styles` y `theme` están exentos. La cobertura de líneas solo puede subir: el piso vive en `.guardrails/baseline.json`.

Los umbrales numéricos (10, 40, 60, 3…) están juntos, con su razón, en `src/core/domain/thresholds.ts`.

## Packs

El núcleo no conoce ningún lenguaje: pide a los packs activos sus restricciones, herramientas, hooks y pasos de CI. Los packs se apilan con `extends` y `detect` puede activar varios a la vez; el perfil (`.guardrails/profile.json`) lista los activos.

| Pack | Extiende | Se activa con | Añade |
| --- | --- | --- | --- |
| `js-ts` | | `package.json` (0,6) y `tsconfig.json` (1) | Todo el catálogo base, ESLint, `tsc`, Vitest |
| `node` | `js-ts` | un servidor o CLI (`express`, `fastify`, `commander`…) o `bin` | `env-through-config`, `no-process-exit`, `no-module-cache` |
| `react` | `js-ts` | dependencia `react` | `rules-of-hooks`, `effects-in-hooks`, `no-state-mutation`, `pure-components`, `hook-body-order`, `restrict-timers`; con React Compiler `no-manual-memoization`; con TanStack Query `query-key-constant` y `cache-policy-constant` |
| `react-native` | `react` | `react-native` o `expo` | `rn-no-heavy-inline-styles`, `rn-virtualized-lists`, `rn-no-logic-in-render`, `rn-native-import-limits`; Jest con `jest-expo` en vez de Vitest |
| `nextjs` | `react` | dependencia `next` | `next-no-unnecessary-use-client`, `next-server-client-boundary`, `next-thin-routes`, `next-thin-api-routes` (App Router y Pages Router) |
| `astro` | `js-ts` | dependencia `astro` | `astro-thin-endpoints` (endpoints de `src/pages`); `astro.config.*`, `src/middleware.ts`, `src/content.config.ts` y `src/actions` quedan exentos de `no-default-export`. Con React activa también `react` |

Un pack se activa con confianza de 0,5 o más. Next con React activa `js-ts`, `react` y `nextjs`; Astro activa `js-ts` y `astro`.

## Capa de GitHub

`init` genera estos archivos; ninguno se ejecuta contra GitHub por sí solo.

- **CI bloqueante** (`guardrails-ci.yml`): lint, typecheck, tests con cobertura, build y `guardrails check`, sin `|| true` ni `continue-on-error`. Jobs `check` y `status`.
- **Ruleset de la rama base**: JSON más `branch-protection.sh` en `.guardrails/github/`. Exige PR, los checks `check` y `status`, rama al día, sin force-push, sin borrado y sin bypass. Se aplica solo si una persona lo pide (`guardrails apply branch-protection --execute`).
- **Auto-merge** (`guardrails-auto-merge.yml`): al etiquetar un PR con `automerge` corre `gh pr merge --auto --squash`, que espera a que todos los checks estén en verde.
- **Rollback** (`guardrails-rollback.yml`): abre un PR de revert (`gh workflow run guardrails-rollback.yml -f sha=<sha>`) que pasa por el mismo CI, más un smoke posterior al merge que abre un issue si la rama base se rompe.
- **Dependabot**: actualizaciones semanales por ecosistema.
- **CODEOWNERS** (`--owner @usuario`; `init` lo deduce del remoto `origin`) y **plantilla de PR** con la lista de verificación.

`audit` comprueba con `gh api` que la protección de la rama base esté activa.

## Ratchet y learn: el entorno se automejora

**Ratchet.** En un proyecto existente, `init` no rompe nada: lo que ya cumple va a `error` y lo demás a `warn`, con el conteo actual en `.guardrails/baseline.json`. En cada `check`:

- una regla en `warn` no puede tener más violaciones que su baseline (si las tiene, error `ratchet/<regla>`);
- si las violaciones bajan, el baseline baja con ellas;
- al llegar a 0, la regla sube sola a `error`.

La cobertura sigue la misma lógica con un piso que solo sube. `exact-deps` también entra al ratchet.

**Learn.** `guardrails learn` lee cuatro fuentes y propone qué instalar o crear: el historial de `check` (`.guardrails/history.jsonl`, una regla que aparece en 3 o más ejecuciones es un patrón), los commits `fix` y `revert`, los comentarios de review y los logs de CI fallidos (los dos últimos con `gh`). Además mide su propio costo: `slow-rule` (una regla que domina el tiempo de ESLint), `slow-ci-step` y `duplicate-work` (pasos del CI que dominan el job o repiten lo que ya hace `guardrails check`, leídos de los últimos runs con `gh`) y `noisy-rule` (una regla con 20 o más violaciones que no baja en 3 checks). `guardrails learn --open-issue` los abre como un solo issue (se actualiza en lugar de duplicarse) y `.github/workflows/guardrails-learn.yml` lo corre cada lunes. Ninguna propuesta es apagar un check: son cambios de código, de alcance o de implementación. Cada propuesta trae la evidencia y el comando: `guardrails apply <id>`, `add-rule` o pagar deuda del baseline, de la mayor a la menor.

## Configuración del proyecto (`.guardrails/config.json`)

Archivo opcional, versionado, que `check`, `audit`, `plan`, `init` y `pr-status` leen. Sin él todo funciona con los valores por defecto.

```json
{
  "ignoreRules": ["guardrails/no-let"],
  "declined": { "auto-merge": "el equipo mergea a mano", "exact-deps": "se permiten rangos", "tests": "sin gate de tests" },
  "tests": { "location": "mirror:tests" },
  "baseBranch": { "pattern": "release/{EXPO_PUBLIC_VERSION}", "from": ".env.version" }
}
```

- `ignoreRules`: reglas que `check`, `audit` y `pr-status` no cuentan ni reportan (ni el ratchet). Acepta reglas de ESLint, códigos `TS####` y `override/<regla>`.
- `declined`: constraints que el equipo rechaza. `plan` los muestra como `declined` (no `GAP`), `init`/`audit`/`learn` no los cuentan, y con `exact-deps` o `tests` declinados dejan de emitirse sus diagnósticos.
- `tests.location`: `colocated` (por defecto, `x.test.ts` junto a `x.ts`) o `mirror:<dir>` (`src/lib/a.ts` se prueba en `<dir>/src/lib/a.test.ts`). `test-next-to-logic` y la config de Vitest respetan esa ubicación.
- `baseBranch`: rama base dinámica. `pattern` rellena `{VAR}` desde `from` (archivo `KEY=valor`) o el entorno; `command` usa la primera línea de la salida de un comando. Lo usan `audit`, `branch-protection`, el CI y el diff de `pr-status`.

**Raíces de código.** `init` aplica las reglas a todas las carpetas con `.ts/.tsx` (`src`, `app`, las del `include` de tsconfig y cualquier otra raíz), excepto `tests`, `scripts`, `ios`, `android`, `.expo`, `dist` y similares. Si hay `expo-router`, los archivos de `app/` (o `src/app/`) quedan exentos de `no-default-export`. El React Compiler se detecta también por `experiments.reactCompiler` en `app.json` / `app.config.*`.

**Overrides.** `check` y `audit` avisan (`override/<regla>`) cuando la config de ESLint del proyecto baja una regla de guardrails después de `guardrailsConfig`. Con `eslint-plugin-react-hooks`, `react-hooks/exhaustive-deps` y `set-state-in-effect` pasan a ser reglas de guardrails con ratchet.

**Ratchet con shards.** Cada `check --shard i/n --counts-out f.json` guarda sus conteos; el job `ratchet` del workflow los descarga y `guardrails ratchet <archivos>` los suma antes de compararlos con el baseline.

**Hooks de Claude existentes.** `claude-check-on-edit` reconoce un hook `PostToolUse` (o un script) que ya corre `guardrails check`, y `claude-deny-bypass` cuenta como presentes las reglas `deny` que ya cubren una entrada.

## Rendimiento y concurrencia

Varios agentes corriendo `check`, `tsc` y `eslint` sobre todo el repo a la vez dejaron una laptop inutilizable. El CLI lo hace imposible sin que el agente tenga que acordarse de nada, para `check`, `audit`, `self-check` e `init`:

- **Una corrida pesada por máquina y por repo.** Un lock en el directorio de caché del usuario (`~/Library/Caches/guardrails` en macOS, `$XDG_CACHE_HOME/guardrails` o `~/.cache/guardrails` en Linux, o `GUARDRAILS_CACHE_DIR`) guarda el pid de quien lo tiene. La segunda corrida espera en cola y avisa por stderr (`guardrails: otra corrida en curso en <repo>, esperando`); nunca lanza una segunda en paralelo. Si el pid ya no existe (crash, kill) el lock se libera solo. Si la espera pasa de `GUARDRAILS_LOCK_TIMEOUT_MS` (600000 por defecto, o `--lock-timeout <segundos>`), falla con `error[busy]` y exit 3.
- **Caché por contenido del árbol.** La clave es el hash del contenido de los archivos del repo (tracked y sin trackear, sin `.gitignore`), el HEAD, la rama base, la versión del CLI, los packs y las rutas. Si nada cambió desde la última corrida, devuelve el resultado guardado sin ejecutar `eslint` ni `tsc` (`cached: true` en el JSON). Quien esperaba en la cola también lo aprovecha cuando la corrida anterior ya produjo el resultado. `--no-cache` fuerza una corrida nueva. Solo se guarda un resultado donde todas las herramientas corrieron y la corrida no modificó archivos.
- **`tsc` incremental por defecto**, con `--tsBuildInfoFile` en el directorio de caché (nunca en el repo). Nunca se pasa `--incremental false`.
- **Modo por rutas.** `guardrails check src/foo src/bar/x.ts` corre `eslint` solo sobre esas rutas y filtra los errores de `tsc` a esas rutas (el typecheck sigue leyendo el proyecto, pero incremental). Un agente valida su carpeta sin analizar el repo entero.
- **Tope de procesos y memoria.** `GUARDRAILS_MAX_JOBS` (1 por defecto) es el máximo de corridas pesadas por máquina; `eslint` y `tsc` corren en paralelo dentro de la corrida, y ESLint reparte los archivos en `GUARDRAILS_ESLINT_THREADS` hilos (por defecto `min(4, cpus-1)`; con `GUARDRAILS_MAX_JOBS` mayor se reparte la máquina). Los procesos hijos llevan `NODE_OPTIONS=--max-old-space-size=<GUARDRAILS_MAX_OLD_SPACE_MB>` (2048 por defecto) salvo que ya traigan uno.

El bloque que `init` y `agents-md` escriben en AGENTS.md lo explica a los agentes: validar con rutas, no relanzar mientras una corrida espera, no pasar `--incremental false` ni correr `tsc`/`eslint` a mano sobre todo el repo.

Límite conocido: los hooks generados (`.claude/hooks/guardrails-check.sh`, pre-commit) siguen llamando a `eslint` y al script `typecheck` del repo directamente, sin pasar por el lock.

- **CI en paralelo (lo que hizo pixel-kit en su PR #245).** `check --shard i/n` revisa la i-ésima de n partes de los archivos fuente versionados (reparto por orden alfabético, sin huecos ni solapes). El workflow generado, en repos con 400 o más archivos fuente, corre `static` como matriz de 3 shards, `verify` (tests y build) en paralelo, cachea el directorio del CLI (`actions/cache`, clave por rama y `sha`, con restore por rama) y un job agregador `check` que es el required check. Con el CLI instalado no repite `lint` ni `typecheck`: los cubre `guardrails check` sobre los archivos de `sourceGlobs`; lo que quede fuera de ellos (por ejemplo la config de ESLint) hay que cubrirlo con un job aparte.
- **Ciclos de imports sin el costo de ESLint.** Si la config de ESLint activa `import/no-cycle`, `check` lo apaga para ESLint y lo calcula con un grafo de imports propio (tsconfig `paths`, `baseUrl`, `extends`, `index`, `.js`→`.ts`, ignora `import type`) en una sola pasada: reporta el mismo `import/no-cycle`, en las mismas líneas y con la misma severidad, así que el baseline y el ratchet no cambian. En un repo Next de ~1800 archivos la regla costaba 81 s de 98 s de ESLint; el grafo tarda 0,14 s. `GUARDRAILS_NATIVE_CYCLES=0` la devuelve a ESLint, y si el grafo falla por cualquier motivo ESLint la sigue ejecutando.
- **Tiempos medidos.** Cada `check` guarda en `.guardrails/history.jsonl` los ms de las fases y de las reglas más caras; `learn` los usa (ver arriba).

## Añadir una regla o un pack

**Regla.** Cuando la IA recibe una corrección que una regla podría atrapar:

```sh
guardrails add-rule no-fetch-en-componentes \
  --message "Llama a la API desde la capa de servicios" \
  --selector "CallExpression[callee.name='fetch']" \
  --bad "fetch(url);" --good "getUser(id);"
```

Genera la regla y su test en `eslint/guardrails/rules/`, la instala en `warn` y mide las violaciones existentes. Cuando lleguen a 0, `add-rule <nombre> --promote` la sube a `error`. Las reglas son `.mjs` para que ESLint las cargue sin paso de build.

**Pack.** Un ecosistema nuevo es una carpeta `src/packs/<id>/` que exporta un `Pack` (`src/core/domain/pack.ts`) y una línea en `src/packs/index.ts`. El pack declara `detect`, `profile`, su catálogo de `constraints`, los adaptadores de herramientas (linter, typecheck, formatter, test), `analyze`, y los hooks y pasos de CI que aporta. El núcleo nunca importa un pack, y `.guardrails/layers.json` lo hace cumplir con `import-boundaries`. AGENTS.md explica el detalle para Python o Go; esos packs no existen todavía.

## Estado y limitaciones

- **Solo JavaScript y TypeScript.** Los cinco packs son de ese ecosistema; Python y Go están documentados, no implementados.
- **Publicado en npm como `@whil/guardrails`** (release automático en cada merge, ver Release).
- **Probado en fixtures**, no en proyectos reales de terceros. El flujo de PR (`pr-status`, `pr-repair`, comentario y artifact del CI) se ejercita en este repo.
- `init` no instala dependencias salvo con `--install`; si faltan (`eslint`, `typescript-eslint`, el runner de tests), las lista como primer paso.
- Los hooks y el CI generados asumen GitHub.
- Los mensajes del CLI están en inglés, salvo dos líneas del resumen de `check`, que están en español.
- Los tests de las reglas (`*.test.mjs`) se ejecutan con `add-rule`; el CI del repo corre los de Vitest.

## Release

Cada merge a `main` publica solo, sin pasos manuales. `.github/workflows/publish.yml` corre cuando `Guardrails CI` termina en verde sobre un push a `main` (no repite lint ni tests: ya los pasó ese commit) y:

1. toma la versión más alta entre npm y los tags `v*`; si npm tiene una versión sin tag (el caso de `0.2.1`), la etiqueta en el commit que la puso en `package.json`;
2. lee los commits desde ese tag y calcula la versión con Conventional Commits: `feat` sube minor, `fix`, `perf` y `revert` suben patch, un `!` o `BREAKING CHANGE` sube major (antes de 1.0 sube minor); `chore`, `docs`, `ci`, `test` y `refactor` no publican nada;
3. escribe esa versión en `package.json` solo dentro del runner (el repo no recibe un commit de bump, porque `main` está protegida), construye, verifica con `scripts/check-pack.mjs` que el paquete solo contiene `dist`, `catalog-assets`, `README.md`, `LICENSE` y `package.json`, corre `self-check` y publica con `npm publish --provenance --access public` por OIDC (npm trusted publishing, sin token);
4. crea el tag `vX.Y.Z` y el release de GitHub con las notas generadas.

Si npm ya tiene esa versión, salta el publish y solo crea el tag, así que reintentar es seguro (`workflow_dispatch`). La versión de `package.json` en `main` es la del último bump manual; la verdad es el tag y npm. Publica con npm trusted publishing (el Trusted Publisher del paquete apunta a `publish.yml`), sin `NPM_TOKEN`: el run de `v0.2.0` falló con `ENEEDAUTH` (secret aún no creado) y el de `v0.3.0` con `EOTP` (token que pedía OTP).

La procedencia (`--provenance`) solo la acepta npm desde GitHub Actions con un repo público, así que está en el flag del workflow y no en `publishConfig`. Un `npm publish` local no la lleva; si el repo pasara a privado habría que quitar el flag.

Este repo se valida con sus propias reglas: `pnpm self-check`. Plan y decisiones: `planning/plan.md`.
