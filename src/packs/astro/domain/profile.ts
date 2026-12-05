import type { Facts } from "../../../core/domain/facts.js";
import type { AstroData } from "./data.js";

const CONFIGS = ["**/*.config.{ts,mjs,js,cjs,mts}"];
const ENDPOINTS = "**/src/pages/**/*.{ts,js,mts,mjs}";
const ENTRY_FILES = ["**/src/{middleware,content.config}.{ts,js}", "**/src/actions/**/*.{ts,js}"];

export function astroData(facts: Facts, version: string | null): AstroData {
  const pages = facts.present.includes("src/pages");
  const endpointGlobs = pages ? [ENDPOINTS] : [];
  return { version, pages, endpointGlobs, routeGlobs: [...CONFIGS, ...endpointGlobs, ...ENTRY_FILES] };
}
