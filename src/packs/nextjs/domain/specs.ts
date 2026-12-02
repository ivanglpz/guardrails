import { THRESHOLDS } from "../../../core/domain/thresholds.js";
import { own } from "../../js-ts/domain/catalog-specs.js";
import type { EslintSpec } from "../../js-ts/domain/catalog-specs.js";
import { nextOf } from "./data.js";

const MAX_ROUTE_LINES = THRESHOLDS.routeLines.value;
const MAX_API_LINES = THRESHOLDS.apiRouteLines.value;

export const NEXTJS_SPECS: readonly EslintSpec[] = Object.freeze([
  {
    id: "next-no-unnecessary-use-client",
    title: "'use client' only where the file needs the client",
    why: "A client boundary ships the file and everything it imports to the browser; without hooks, handlers or browser APIs it should stay a server component.",
    rules: [{ name: own("no-unnecessary-use-client"), fix: "Delete the `'use client'` directive, or move the interactive part into a small client component and keep this file on the server.", probe: "'use client';\nexport function A() {\n  return null;\n}\n" }],
  },
  {
    id: "next-server-client-boundary",
    title: "Client files never import server-only modules",
    why: "A 'use client' file that imports next/headers, server-only, Node built-ins or a server folder breaks the build or leaks server code to the browser.",
    rules: [{ name: own("client-imports-server"), fix: "Fetch the data in a server component and pass it down as props, or call a server action or route handler from the client.", probe: "'use client';\nimport { cookies } from \"next/headers\";\nexport const a = cookies;\n" }],
  },
  {
    id: "next-thin-routes",
    title: `Page and layout files stay under ${String(MAX_ROUTE_LINES)} lines`,
    why: "A route file only wires data to a view; logic that lives in the route cannot be reused or tested.",
    applies: (profile) => (nextOf(profile).pageGlobs.length === 0 ? "no page or layout files detected" : null),
    rules: [{ name: own("thin-routes"), files: (profile) => nextOf(profile).pageGlobs, options: () => [{ max: MAX_ROUTE_LINES }], fix: "Move the logic to a feature module or a server function and keep the route as composition: fetch, then render a view component." }],
  },
  {
    id: "next-thin-api-routes",
    title: `API routes stay under ${String(MAX_API_LINES)} lines`,
    why: "A route handler should parse the request, call a service and return a response; business logic in the handler cannot be reused or tested.",
    applies: (profile) => (nextOf(profile).apiGlobs.length === 0 ? "no route handlers or pages/api files detected" : null),
    rules: [{ name: own("thin-api-routes"), files: (profile) => nextOf(profile).apiGlobs, options: () => [{ max: MAX_API_LINES }], fix: "Move the logic to a service module; the handler parses the request, calls the service and returns the response." }],
  },
]);
