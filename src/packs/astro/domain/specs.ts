import { THRESHOLDS } from "../../../core/domain/thresholds.js";
import { own } from "../../js-ts/domain/catalog-specs.js";
import type { EslintSpec } from "../../js-ts/domain/catalog-specs.js";
import { astroOf } from "./data.js";

const MAX_ENDPOINT_LINES = THRESHOLDS.apiRouteLines.value;

export const ASTRO_SPECS: readonly EslintSpec[] = Object.freeze([
  {
    id: "astro-thin-endpoints",
    title: `Astro endpoints stay under ${String(MAX_ENDPOINT_LINES)} lines`,
    why: "An endpoint should parse the request, call a service and return a response; business logic in the endpoint cannot be reused or tested.",
    applies: (profile) => (astroOf(profile).endpointGlobs.length === 0 ? "no endpoints detected in src/pages" : null),
    rules: [{ name: own("thin-api-routes"), files: (profile) => astroOf(profile).endpointGlobs, options: () => [{ max: MAX_ENDPOINT_LINES }], fix: "Move the logic to a service module; the endpoint parses the request, calls the service and returns the response." }],
  },
]);
