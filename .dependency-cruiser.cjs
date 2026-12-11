/**
 * Import graph rules for Open Finance. See docs/ARCHITECTURE.md.
 *
 * ESLint gives quick feedback per file; this config checks the whole graph:
 * feature levels, public doors, cycles and layer direction.
 *
 * To add a feature: add it to scripts/feature-levels.cjs (and to the table in
 * docs/ARCHITECTURE.md) in the PR that creates it.
 */

const FEATURE_LEVELS = require("./scripts/feature-levels.cjs")

const PUBLIC_DOORS = "(index|client|events)\\.(ts|tsx)$"
const REGISTRY_DOORS = "(mcp|jobs)\\.ts$"
const any = (names) => `(${names.join("|")})`

/** One rule per feature: no imports of features on the same or a higher level. */
const levelRules = Object.entries(FEATURE_LEVELS).flatMap(([name, level]) => {
  const notLower = Object.entries(FEATURE_LEVELS)
    .filter(([other, otherLevel]) => other !== name && otherLevel >= level)
    .map(([other]) => other)
  if (notLower.length === 0) return []
  return [
    {
      name: `feature-level-${name}`,
      severity: "error",
      comment: `${name} (L${level}) may only import features on a lower level. Talk upward with events (docs/ARCHITECTURE.md, section 3).`,
      from: { path: `^src/features/${name}/` },
      to: { path: `^src/features/${any(notLower)}/` },
    },
  ]
})

/**
 * Every tool SDK has one importer: its layer (docs/ARCHITECTURE.md, section 8).
 * `module` matches a resolved package under node_modules or an unresolved name.
 */
const TOOL_LAYERS = [
  {
    name: "tool-resend-only-in-email-layer",
    module: "resend",
    allowed: ["^src/lib/email/"],
  },
  {
    name: "tool-supabase-only-in-supabase-layer",
    module: "@supabase/[^/]+",
    allowed: ["^src/lib/supabase/"],
  },
  {
    name: "tool-inngest-only-in-jobs",
    module: "inngest",
    allowed: [
      "^src/lib/jobs/",
      "^src/features/[^/]+/jobs/",
      "^src/features/[^/]+/jobs\\.ts$",
      "^src/server/inngest/",
    ],
  },
  {
    name: "tool-observability-only-in-observability",
    module: "(pino|@opentelemetry/[^/]+)",
    allowed: ["^src/server/observability/"],
  },
].map(({ name, module, allowed }) => ({
  name,
  severity: "error",
  comment: `Only the tool's layer imports it; everything else calls the layer (docs/ARCHITECTURE.md, section 8).`,
  from: { path: "^src/", pathNot: [...allowed, "\\.test\\.tsx?$"] },
  to: { path: `(^|node_modules/)${module}(/|$)` },
}))

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      comment:
        "Circular imports make features impossible to reason about in isolation.",
      from: {},
      to: { circular: true },
    },
    {
      name: "unknown-feature",
      severity: "error",
      comment:
        "Every folder in src/features needs a level in .dependency-cruiser.cjs.",
      from: {
        path: `^src/features/(?!${any(Object.keys(FEATURE_LEVELS))}/)[^/]+/`,
      },
      to: {},
    },
    ...levelRules,
    {
      name: "feature-private-from-feature",
      severity: "error",
      comment:
        "Another feature is reachable only through its public doors: index, client, events.",
      from: { path: "^src/features/([^/]+)/" },
      to: {
        path: "^src/features/[^/]+/",
        pathNot: ["^src/features/$1/", `^src/features/[^/]+/${PUBLIC_DOORS}`],
      },
    },
    {
      name: "feature-private-from-outside",
      severity: "error",
      comment:
        "Routes and infrastructure reach a feature only through index, client or events.",
      from: {
        pathNot: ["^src/features/", "^src/server/(mcp|inngest)/registry\\.ts$"],
      },
      to: {
        path: "^src/features/",
        pathNot: `^src/features/[^/]+/${PUBLIC_DOORS}`,
      },
    },
    {
      name: "registry-doors",
      severity: "error",
      comment:
        "The MCP and Inngest registries import only a feature's mcp.ts or jobs.ts.",
      from: { path: "^src/server/(mcp|inngest)/registry\\.ts$" },
      to: {
        path: "^src/features/",
        pathNot: `^src/features/[^/]+/${REGISTRY_DOORS}`,
      },
    },
    {
      name: "no-app-imports",
      severity: "error",
      comment: "Nothing imports from routes; routes are the top of the graph.",
      from: { pathNot: "^src/app/" },
      to: { path: "^src/app/" },
    },
    {
      name: "server-no-features",
      severity: "error",
      comment:
        "Infrastructure holds no business rules and does not depend on features (registries excepted).",
      from: {
        path: "^src/server/",
        pathNot: "^src/server/(mcp|inngest)/registry\\.ts$",
      },
      to: { path: "^src/features/" },
    },
    ...TOOL_LAYERS,
    {
      name: "shared-is-domain-free",
      severity: "error",
      comment:
        "lib, hooks and shared components must not depend on features, server code or the database (tool layers excepted, see lib-layer-server-access).",
      from: {
        path: "^src/(lib|hooks|components)/",
        pathNot: "^src/lib/(email|jobs|supabase)/",
      },
      to: { path: "^src/(features|server|db|app)/" },
    },
    {
      name: "layer-public-door",
      severity: "error",
      comment:
        "Tool layers and the logger are used through their index only; their other files are private.",
      from: {
        path: "^src/",
        pathNot: [
          "^src/lib/(email|jobs)/",
          "^src/server/observability/",
          // env.ts shares the log level names with the logger's schema.
          "^src/server/env\\.ts$",
        ],
      },
      to: {
        path: "^src/(lib/(email|jobs)|server/observability)/",
        pathNot: "/index\\.ts$",
      },
    },
    {
      name: "lib-browser-client-is-client-safe",
      severity: "error",
      comment:
        "The browser Supabase client ships to the browser: it imports nothing from src/server, features, db or app.",
      from: { path: "^src/lib/supabase/browser\\.ts$" },
      to: { path: "^src/(features|server|db|app)/" },
    },
    {
      name: "lib-layer-server-access",
      severity: "error",
      comment:
        "Tool layers in src/lib may import only src/server/env.ts and the observability public door.",
      from: {
        path: "^src/lib/(email|jobs|supabase)/",
        pathNot: "^src/lib/supabase/browser\\.ts$",
      },
      to: {
        path: "^src/(features|server|db|app)/",
        pathNot: "^src/server/(env\\.ts|observability/index\\.ts)$",
      },
    },
    {
      name: "db-only-in-queries",
      severity: "error",
      comment:
        "Drizzle and the schema are used only by a feature's queries.ts (and src/db, src/server/db).",
      from: {
        pathNot: [
          "^src/features/[^/]+/queries\\.ts$",
          "^src/db/",
          "^src/server/db/",
          "\\.test\\.ts$",
        ],
      },
      to: {
        path: [
          "^src/db/",
          "^src/server/db/client\\.ts$",
          "node_modules/drizzle-orm/",
        ],
      },
    },
    {
      name: "admin-db-only-in-jobs",
      severity: "error",
      comment:
        "The RLS-bypassing admin client is allowed only in Inngest jobs.",
      from: {
        pathNot: [
          "^src/features/[^/]+/jobs/",
          "^src/server/inngest/",
          "^src/server/db/",
        ],
      },
      to: { path: "^src/server/db/admin\\.ts$" },
    },
    {
      name: "not-to-test",
      severity: "error",
      comment: "Production code never imports test files.",
      from: { pathNot: "\\.test\\.tsx?$" },
      to: { path: "\\.test\\.tsx?$" },
    },
    {
      name: "not-to-dev-dep",
      severity: "error",
      comment: "Production code must not depend on devDependencies.",
      from: { path: "^src/", pathNot: "\\.test\\.tsx?$" },
      to: { dependencyTypes: ["npm-dev"], dependencyTypesNot: ["type-only"] },
    },
  ],
  options: {
    doNotFollow: { path: ["node_modules"] },
    exclude: { path: ["^tests/architecture/fixtures/", "\\.next/"] },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
    reporterOptions: {
      dot: {
        collapsePattern: "^(node_modules/[^/]+|src/features/[^/]+|src/[^/]+)",
      },
    },
  },
}
