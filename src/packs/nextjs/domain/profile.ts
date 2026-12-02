import type { Facts } from "../../../core/domain/facts.js";
import type { NextData } from "./data.js";

const CONFIGS = ["**/*.config.{ts,mjs,js,cjs,mts}"];
const APP_FILES = "{page,layout,loading,error,global-error,not-found,template,default}";

function routerOf(facts: Facts): NextData["router"] {
  const app = facts.present.includes("src/app") || facts.present.includes("app");
  const pages = facts.present.includes("src/pages") || facts.present.includes("pages");
  return app && pages ? "both" : app ? "app" : pages ? "pages" : null;
}

export function nextData(facts: Facts, version: string | null): NextData {
  const router = routerOf(facts);
  const app = router === "app" || router === "both";
  const pages = router === "pages" || router === "both";
  const pageGlobs = [...(app ? [`**/app/**/${APP_FILES}.{ts,tsx}`] : []), ...(pages ? ["**/pages/**/*.{ts,tsx}"] : [])];
  const apiGlobs = [...(app ? ["**/app/**/route.{ts,tsx}"] : []), ...(pages ? ["**/pages/api/**/*.{ts,tsx}"] : [])];
  return {
    version,
    router,
    pageGlobs,
    apiGlobs,
    routeGlobs: [...CONFIGS, ...pageGlobs, ...apiGlobs, "**/app/**/route.{ts,tsx}", "**/{middleware,proxy,instrumentation}.{ts,js}"],
  };
}
