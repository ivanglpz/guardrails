import { definePack } from "../../core/domain/pack-defaults.js";
import type { Detection } from "../../core/domain/pack.js";
import { eslintConstraint } from "../js-ts/app/eslint-constraints.js";
import { fixesOf } from "../js-ts/domain/catalog-specs.js";
import { jsTs } from "../js-ts/domain/data.js";
import { packageRunCommand } from "../js-ts/domain/profile-pure.js";
import { dependenciesOf, packageField } from "../js-ts/domain/profile.js";
import { routeGlobsFor, routerDir } from "./domain/routes.js";
import { REACT_NATIVE_SPECS } from "./domain/specs.js";
import { JEST_EXPO_SPEC } from "./domain/testing.js";


export const reactNativePack = definePack({
  id: "react-native",
  title: "React Native and Expo: StyleSheet over heavy inline styles, virtualized lists, no logic in JSX, no web or Node imports",
  extends: ["react"],
  probe: { paths: ["app.json", "app.config.ts", "app.config.js", "eas.json", "app", "src/app"], json: ["app.json"], text: [], tree: [] },
  detect: (facts): Detection => {
    const deps = dependenciesOf(facts);
    const evidence = ["react-native", "expo"].filter((name) => deps.has(name));
    return { confidence: evidence.length > 0 ? 1 : 0, evidence };
  },
  profile: (facts) => {
    const deps = dependenciesOf(facts);
    const expo = deps.has("expo");
    const appDir = routerDir(facts.present);
    const router = deps.has("expo-router") && appDir !== null;
    return { expo, expoRouter: deps.has("expo-router"), appDir: router ? appDir : null, main: packageField(facts, "main") ?? null, routeGlobs: router ? routeGlobsFor(appDir) : [] };
  },
  constraints: REACT_NATIVE_SPECS.map(eslintConstraint),
  fixes: fixesOf(REACT_NATIVE_SPECS),
  tools: { linter: null, typecheck: null, formatter: null, test: { id: "jest", command: (profile) => (jsTs(profile).scripts.test ? packageRunCommand(jsTs(profile).packageManager, "test") : null) } },
  testing: JEST_EXPO_SPEC,
  describe: () => ["native rules active"],
});
