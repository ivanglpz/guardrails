import { isRecord } from "../../../core/domain/json.js";
import type { Profile } from "../../../core/domain/types.js";

export interface AstroData {
  readonly version: string | null;
  readonly pages: boolean;
  readonly endpointGlobs: readonly string[];
  readonly routeGlobs: readonly string[];
}

const EMPTY: AstroData = { version: null, pages: false, endpointGlobs: [], routeGlobs: [] };

function isAstroData(value: unknown): value is AstroData {
  return isRecord(value) && typeof value["pages"] === "boolean" && Array.isArray(value["endpointGlobs"]);
}

export function astroOf(profile: Profile): AstroData {
  const value = profile.stack["astro"];
  return isAstroData(value) ? value : EMPTY;
}
