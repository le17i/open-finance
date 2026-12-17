// Proves the architecture rules in eslint.config.mjs: each case lints a small
// snippet as if it lived at `filePath` and expects exactly the listed rules.
import assert from "node:assert/strict"
import { join } from "node:path"
import { test } from "node:test"
import { ESLint } from "eslint"

const repoRoot = join(import.meta.dirname, "..", "..")
const eslint = new ESLint({ cwd: repoRoot })

const SERVER_ONLY = 'import "server-only";\n'
const ROUTE_HANDLER = `export async function GET() {\n  return new Response(null, { status: 204 });\n}\n`

const cases = [
  // Public doors
  {
    name: "private file of another feature",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { x } from "@/features/transactions/queries";\nexport const y = x;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "public door of another feature",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { x } from "@/features/transactions/index";\nexport const y = x;\n`,
    expect: [],
  },
  {
    name: "same-feature relative import",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { x } from "./queries";\nexport const y = x;\n`,
    expect: [],
  },

  // Database access
  {
    name: "drizzle in a service",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { eq } from "drizzle-orm";\nexport const y = eq;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "drizzle in queries.ts",
    filePath: "src/features/budgets/queries.ts",
    code: `${SERVER_ONLY}import { eq } from "drizzle-orm";\nexport const y = eq;\n`,
    expect: [],
  },
  {
    name: "admin db in an action",
    filePath: "src/features/budgets/actions.ts",
    code: `"use server";\nimport { adminDb } from "@/server/db/admin";\nexport async function a() { return adminDb; }\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "admin db in a job",
    filePath: "src/features/budgets/jobs/recalculate.ts",
    code: `import { adminDb } from "@/server/db/admin";\nexport const a = adminDb;\n`,
    expect: [],
  },

  // Shared code stays client-safe
  {
    name: "lib importing server code",
    filePath: "src/lib/money.ts",
    code: `import { env } from "@/server/env";\nexport const y = env;\n`,
    expect: ["no-restricted-imports"],
  },

  // Server-only and Server Actions
  {
    name: "service without server-only",
    filePath: "src/features/budgets/service.ts",
    code: `export const y = 1;\n`,
    expect: ["open-finance/require-server-only"],
  },
  {
    name: '"use server" outside actions.ts',
    filePath: "src/features/budgets/mutations.ts",
    code: `${SERVER_ONLY}export async function a() {\n  "use server";\n  return 1;\n}\n`,
    expect: ["open-finance/use-server-location"],
  },
  {
    name: '"use server" in actions.ts',
    filePath: "src/features/budgets/actions.ts",
    code: `"use server";\nexport async function a() { return 1; }\n`,
    expect: [],
  },

  // Naming
  {
    name: "PascalCase file name",
    filePath: "src/components/WalletCard.tsx",
    code: `export function WalletCard() { return null; }\n`,
    expect: ["check-file/filename-naming-convention"],
  },
  {
    name: "kebab-case test file name",
    filePath: "src/features/budgets/rules.int.test.ts",
    code: `export const y = 1;\n`,
    expect: [],
  },
  {
    name: "Next.js route folders",
    filePath: "src/app/(app)/wallets/[walletId]/page.tsx",
    code: `export default function Page() { return null; }\n`,
    expect: [],
  },

  // Route Handlers live only at the documented endpoints (docs/ARCHITECTURE.md, section 5)
  ...[
    "src/app/auth/callback/route.ts",
    "src/app/api/mcp/route.ts",
    "src/app/api/mcp/oauth-protected-resource/route.ts",
    "src/app/api/inngest/route.ts",
  ].map((filePath) => ({
    name: `Route Handler allowed at ${filePath}`,
    filePath,
    code: ROUTE_HANDLER,
    expect: [],
  })),
  ...[
    "src/app/api/wallets/route.ts",
    "src/app/api/mcp/other/route.ts",
    "src/app/auth/other/route.ts",
    "src/app/(app)/export/route.ts",
  ].map((filePath) => ({
    name: `Route Handler rejected at ${filePath}`,
    filePath,
    code: ROUTE_HANDLER,
    expect: ["open-finance/route-handler-location"],
  })),
  {
    name: "page next to an allowed Route Handler is not a Route Handler",
    filePath: "src/app/auth/callback/page.tsx",
    code: `export default function Page() { return null; }\n`,
    expect: [],
  },

  // JSDoc on code that serves other places
  {
    name: "exported service function without JSDoc",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}export function getBudget(id: string) {\n  return id;\n}\n`,
    expect: ["jsdoc/require-jsdoc"],
  },
  {
    name: "exported service arrow function without JSDoc",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}export const getBudget = (id: string) => id;\n`,
    expect: ["jsdoc/require-jsdoc"],
  },
  {
    name: "exported service function with JSDoc",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}/**\n * Finds a budget of the current workspace.\n *\n * @param id - Budget id.\n * @returns The budget id.\n */\nexport function getBudget(id: string) {\n  return id;\n}\n`,
    expect: [],
  },
  {
    name: "JSDoc without @param",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}/** Finds a budget of the current workspace. */\nexport function getBudget(id: string) {\n  return id;\n}\n`,
    expect: ["jsdoc/require-param"],
  },
  {
    name: "JSDoc without description",
    filePath: "src/lib/money.ts",
    code: `/**\n * @param value - Amount.\n */\nexport function format(value: number) {\n  return value;\n}\n`,
    expect: ["jsdoc/require-description"],
  },
  {
    name: "JSDoc repeating TypeScript types",
    filePath: "src/lib/money.ts",
    code: `/**\n * Formats an amount.\n *\n * @param {number} value - Amount.\n */\nexport function format(value: number) {\n  return value;\n}\n`,
    expect: ["jsdoc/no-types"],
  },
  {
    name: "private helper needs no JSDoc",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}function helper(id: string) {\n  return id;\n}\n\n/**\n * Finds a budget.\n *\n * @param id - Budget id.\n * @returns The budget id.\n */\nexport function getBudget(id: string) {\n  return helper(id);\n}\n`,
    expect: [],
  },
  {
    name: "queries.ts is not required to have JSDoc",
    filePath: "src/features/budgets/queries.ts",
    code: `${SERVER_ONLY}export function findBudget(id: string) {\n  return id;\n}\n`,
    expect: [],
  },

  // Tool boundaries: each SDK is imported only by its layer (docs/ARCHITECTURE.md, section 8)
  {
    name: "resend in an action",
    filePath: "src/features/budgets/actions.ts",
    code: `"use server";\nimport { Resend } from "resend";\nexport const r = Resend;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "resend in the email layer",
    filePath: "src/lib/email/resend.ts",
    code: `${SERVER_ONLY}import { Resend } from "resend";\nexport const r = Resend;\n`,
    expect: [],
  },
  {
    name: "resend in the jobs layer",
    filePath: "src/lib/jobs/index.ts",
    code: `${SERVER_ONLY}import { Resend } from "resend";\nexport const r = Resend;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "supabase in a service",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { createClient } from "@supabase/supabase-js";\nexport const c = createClient;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "supabase in a component",
    filePath: "src/components/user-menu.tsx",
    code: `import { createBrowserClient } from "@supabase/ssr";\nexport const c = createBrowserClient;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "supabase in the supabase layer",
    filePath: "src/lib/supabase/server.ts",
    code: `${SERVER_ONLY}import { createServerClient } from "@supabase/ssr";\nexport const c = createServerClient;\n`,
    expect: [],
  },
  {
    name: "inngest in a service",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { Inngest } from "inngest";\nexport const i = Inngest;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "inngest in a job function",
    filePath: "src/features/budgets/jobs/recalculate.ts",
    code: `import { Inngest } from "inngest";\nexport const i = Inngest;\n`,
    expect: [],
  },
  {
    name: "inngest in a feature's jobs.ts",
    filePath: "src/features/budgets/jobs.ts",
    code: `import { Inngest } from "inngest";\nexport const i = Inngest;\n`,
    expect: [],
  },
  {
    name: "inngest in the jobs layer",
    filePath: "src/lib/jobs/inngest-client.ts",
    code: `${SERVER_ONLY}import { Inngest } from "inngest";\nexport const i = Inngest;\n`,
    expect: [],
  },
  {
    name: "pino in an action",
    filePath: "src/features/budgets/actions.ts",
    code: `"use server";\nimport pino from "pino";\nexport const l = pino;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "pino in the observability layer",
    filePath: "src/server/observability/logger.ts",
    code: `${SERVER_ONLY}import pino from "pino";\nexport const l = pino;\n`,
    expect: [],
  },
  {
    name: "opentelemetry in a service",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { trace } from "@opentelemetry/api";\nexport const t = trace;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "opentelemetry in the observability layer",
    filePath: "src/server/observability/trace.ts",
    code: `${SERVER_ONLY}import { trace } from "@opentelemetry/api";\nexport const t = trace;\n`,
    expect: [],
  },

  // Layers in src/lib are server-only and may read env and the logger, nothing else from the server
  {
    name: "email layer without server-only",
    filePath: "src/lib/email/index.ts",
    code: `export const y = 1;\n`,
    expect: ["open-finance/require-server-only"],
  },
  {
    name: "browser supabase client needs no server-only",
    filePath: "src/lib/supabase/browser.ts",
    code: `import { createBrowserClient } from "@supabase/ssr";\nexport const c = createBrowserClient;\n`,
    expect: [],
  },
  {
    name: "email layer reading env",
    filePath: "src/lib/email/index.ts",
    code: `${SERVER_ONLY}import { env } from "@/server/env";\nexport const y = env;\n`,
    expect: [],
  },
  {
    name: "email layer using the logger public door",
    filePath: "src/lib/email/index.ts",
    code: `${SERVER_ONLY}import { createLogger } from "@/server/observability";\nexport const y = createLogger;\n`,
    expect: [],
  },
  {
    name: "email layer importing the database",
    filePath: "src/lib/email/index.ts",
    code: `${SERVER_ONLY}import { getDb } from "@/server/db/client";\nexport const y = getDb;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "email layer importing a feature",
    filePath: "src/lib/email/index.ts",
    code: `${SERVER_ONLY}import { x } from "@/features/budgets/index";\nexport const y = x;\n`,
    expect: ["no-restricted-imports"],
  },

  {
    name: "browser supabase client importing env",
    filePath: "src/lib/supabase/browser.ts",
    code: `import { env } from "@/server/env";\nexport const y = env;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "browser supabase client importing server-only",
    filePath: "src/lib/supabase/browser.ts",
    code: `import "server-only";\nexport const y = 1;\n`,
    expect: ["no-restricted-imports"],
  },

  {
    name: "private file of the email layer",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { createResendClient } from "@/lib/email/resend";\nexport const y = createResendClient;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "private file of the logger",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { redact } from "@/server/observability/redact";\nexport const y = redact;\n`,
    expect: ["no-restricted-imports"],
  },
  {
    name: "public door of the email layer",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}import { sendMail } from "@/lib/email";\nexport const y = sendMail;\n`,
    expect: [],
  },

  // The logger replaces console
  {
    name: "console.log in a service",
    filePath: "src/features/budgets/service.ts",
    code: `${SERVER_ONLY}console.log("x");\nexport const y = 1;\n`,
    expect: ["no-console"],
  },
  {
    name: "console.error in a component",
    filePath: "src/components/user-menu.tsx",
    code: `export const y = () => console.error("x");\n`,
    expect: ["no-console"],
  },
  {
    name: "console in a test",
    filePath: "src/features/budgets/service.test.ts",
    code: `export const y = () => console.log("x");\n`,
    expect: [],
  },

  // Type safety
  {
    name: "explicit any",
    filePath: "src/hooks/use-money.ts",
    code: `export const y = (v: any) => v;\n`,
    expect: ["@typescript-eslint/no-explicit-any"],
  },
]

for (const c of cases) {
  test(c.name, async () => {
    const [result] = await eslint.lintText(c.code, {
      filePath: join(repoRoot, c.filePath),
    })
    const rules = [
      ...new Set(result.messages.map((m) => m.ruleId ?? m.message)),
    ].sort()
    assert.deepEqual(
      rules,
      [...c.expect].sort(),
      JSON.stringify(result.messages, null, 2)
    )
  })
}
