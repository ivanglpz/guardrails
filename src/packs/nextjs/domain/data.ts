import { isRecord } from "../../../core/domain/json.js";
import type { Profile } from "../../../core/domain/types.js";

export interface NextData {
  readonly version: string | null;
  readonly router: "app" | "pages" | "both" | null;
  readonly pageGlobs: readonly string[];
  readonly apiGlobs: readonly string[];
  readonly routeGlobs: readonly string[];
}

const EMPTY: NextData = { version: null, router: null, pageGlobs: [], apiGlobs: [], routeGlobs: [] };

function isNextData(value: unknown): value is NextData {
  return isRecord(value) && Array.isArray(value["pageGlobs"]) && Array.isArray(value["apiGlobs"]);
}

export function nextOf(profile: Profile): NextData {
  const value = profile.stack["nextjs"];
  return isNextData(value) ? value : EMPTY;
}
