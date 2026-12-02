import type { Pack } from "../core/domain/pack.js";
import { jsTsPack } from "./js-ts/index.js";

export const PACKS: readonly Pack[] = Object.freeze([jsTsPack]);
