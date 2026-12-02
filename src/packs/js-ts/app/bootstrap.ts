import type { HookBootstrap } from "../../../core/domain/pack.js";
import { objectAt } from "../../../core/domain/json.js";
import { map, ok } from "../../../core/domain/result.js";
import { editJsonFile, readJsonRecord } from "../../../core/infra/fs.js";

const PREPARE = "git config core.hooksPath .githooks || true";

const prepareOf = (root: string): unknown => objectAt(readJsonRecord(root, "package.json") ?? {}, "scripts")["prepare"];

export const JS_TS_BOOTSTRAP: HookBootstrap = {
  active: ({ root }) => {
    const prepare = prepareOf(root);
    return typeof prepare === "string" && prepare.includes("core.hooksPath");
  },
  ensure: ({ root }) => {
    if (typeof prepareOf(root) === "string") return ok([]);
    return map(editJsonFile(root, "package.json", (value) => ({ ...value, scripts: { ...objectAt(value, "scripts"), prepare: PREPARE } }), false), (change) => [change]);
  },
};
