import type { Pack } from "../core/domain/pack.js";
import { astroPack } from "./astro/index.js";
import { jsTsPack } from "./js-ts/index.js";
import { nextjsPack } from "./nextjs/index.js";
import { nodePack } from "./node/index.js";
import { reactPack } from "./react/index.js";
import { reactNativePack } from "./react-native/index.js";

export const PACKS: readonly Pack[] = Object.freeze([jsTsPack, nodePack, reactPack, reactNativePack, nextjsPack, astroPack]);
