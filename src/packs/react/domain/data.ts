import { isRecord } from "../../../core/domain/json.js";
import type { Profile } from "../../../core/domain/types.js";

export interface ReactData {
  readonly version: string | null;
  readonly compiler: boolean;
  readonly tanstackQuery: boolean;
  readonly hooksPlugin?: boolean;
  readonly hooksSetState?: boolean;
}

const EMPTY: ReactData = { version: null, compiler: false, tanstackQuery: false };

function isReactData(value: unknown): value is ReactData {
  return isRecord(value) && typeof value["compiler"] === "boolean" && typeof value["tanstackQuery"] === "boolean";
}

export function reactOf(profile: Profile): ReactData {
  const value = profile.stack["react"];
  return isReactData(value) ? value : EMPTY;
}
