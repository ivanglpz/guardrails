import { isRecord } from "../../../core/domain/json.js";
import type { JsonObject } from "../../../core/domain/types.js";

const TRUTHY_COMPILER = /\breactCompiler\s*:\s*(?!false\b|null\b|undefined\b)\S/;
const BABEL_COMPILER = /babel-plugin-react-compiler|react-compiler/;

function appJsonEnabled(appJson: JsonObject | undefined): boolean {
  const expo = appJson === undefined ? undefined : isRecord(appJson["expo"]) ? appJson["expo"] : appJson;
  const experiments = expo === undefined ? undefined : expo["experiments"];
  const value = isRecord(experiments) ? experiments["reactCompiler"] : undefined;
  return value !== undefined && value !== false && value !== null;
}

export function detectCompiler(deps: ReadonlySet<string>, texts: Readonly<Record<string, string>>, appJson: JsonObject | undefined): boolean {
  return deps.has("babel-plugin-react-compiler") || appJsonEnabled(appJson) || Object.values(texts).some((text) => TRUTHY_COMPILER.test(text) || BABEL_COMPILER.test(text));
}
