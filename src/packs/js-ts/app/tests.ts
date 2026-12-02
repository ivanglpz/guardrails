import { appError } from "../../../core/domain/errors.js";
import type { AppError } from "../../../core/domain/errors.js";
import type { Constraint, Ctx, Installed } from "../../../core/domain/constraint.js";
import type { TestingSpec } from "../../../core/domain/pack.js";
import { objectAt } from "../../../core/domain/json.js";
import { andThen, err, map, ok } from "../../../core/domain/result.js";
import type { Result } from "../../../core/domain/result.js";
import type { Change, Check } from "../../../core/domain/types.js";
import { CI_FILE, ensureCiStep } from "../../../core/domain/workflows.js";
import { editJsonFile, exists, readJsonRecord, readText, writeIfAbsent, writeManaged } from "../../../core/infra/fs.js";
import { jsTs } from "../domain/data.js";
import { packageRunCommand } from "../domain/profile-pure.js";
import { pickTesting } from "../domain/testing.js";

const stepOf = (ctx: Ctx): string => `      - run: ${packageRunCommand(jsTs(ctx.profile).packageManager, "test")}`;

const testScript = (root: string): string => {
  const script = objectAt(readJsonRecord(root, "package.json") ?? {}, "scripts")["test"];
  return typeof script === "string" ? script : "";
};

function noRunner(): AppError {
  return appError("not-applicable", "no active pack declares a test runner", { rule: "tests", fix: "Activate a js-ts based pack (`guardrails detect`)." });
}

function configChange(ctx: Ctx, spec: TestingSpec): Result<Change, AppError> {
  return exists(ctx.root, spec.configFile) ? ok<Change>({ path: spec.configFile, action: "unchanged" }) : writeIfAbsent(ctx.root, spec.configFile, spec.config(ctx.profile), "tests");
}

function ciChange(ctx: Ctx): Change {
  const text = readText(ctx.root, CI_FILE);
  return text === null ? { path: CI_FILE, action: "unchanged" } : writeManaged(ctx.root, CI_FILE, ensureCiStep(text, stepOf(ctx), "guardrails check --json"));
}

function install(ctx: Ctx): Installed {
  const spec = pickTesting(ctx.packs);
  if (spec === null) return err(noRunner());
  return andThen(configChange(ctx, spec), (config) =>
    map(editJsonFile(ctx.root, "package.json", (value) => ({ ...value, scripts: { test: spec.script, ...objectAt(value, "scripts") } }), false), (script) => ({
      changes: [config, script, ciChange(ctx)],
      notes: [`Tests run in CI (${spec.runner}); run them locally only when asked. Coverage floor lives in .guardrails/baseline.json and only goes up.`],
      violations: [],
      levels: {},
    })),
  );
}

function verify(ctx: Ctx): readonly Check[] {
  const spec = pickTesting(ctx.packs);
  if (spec === null) return [{ name: "test runner declared", ok: false, detail: "no pack declares one" }];
  const config = readText(ctx.root, spec.configFile) ?? "";
  const ci = readText(ctx.root, CI_FILE);
  return [
    { name: `${spec.configFile} reports json-summary coverage`, ok: config.includes("json-summary"), detail: spec.configFile },
    { name: `script test runs ${spec.runner} with coverage`, ok: testScript(ctx.root).includes(spec.runner) && testScript(ctx.root).includes("--coverage"), detail: testScript(ctx.root) || "missing" },
    { name: "CI runs the test script", ok: ci === null || ci.includes(stepOf(ctx).trim()), detail: ci === null ? "no CI workflow yet; ci-workflow adds the step" : CI_FILE },
  ];
}

export const testsConstraint: Constraint = {
  id: "tests",
  title: "Test runner with coverage, run in CI",
  layer: "tests",
  why: "CI is where tests run for every PR; the pack picks the runner (Vitest, or Jest with jest-expo on React Native) so the agent never chooses one.",
  notApplicable: () => null,
  requires: (profile, packs) => {
    const spec = pickTesting(packs);
    return spec === null ? [] : spec.packages.filter((pkg) => !jsTs(profile).dependencies.includes(pkg)).map((pkg) => ({ pkg, reason: `${spec.runner} runner with coverage` }));
  },
  isInstalled: (ctx) => {
    const spec = pickTesting(ctx.packs);
    return spec !== null && exists(ctx.root, spec.configFile) && verify(ctx).every((check) => check.ok);
  },
  install,
  verify,
};
