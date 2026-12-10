// Proves the architecture rules in eslint.config.mjs: each case lints a small
// snippet as if it lived at `filePath` and expects exactly the listed rules.
import assert from "node:assert/strict"
import { join } from "node:path"
import { test } from "node:test"
import { ESLint } from "eslint"

const repoRoot = join(import.meta.dirname, "..", "..")
const eslint = new ESLint({ cwd: repoRoot })

const SERVER_ONLY = 'import "server-only";\n'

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
    filePath: "src/features/budgets/service.ts",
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

  // Type safety
  {
    name: "explicit any",
    filePath: "src/lib/money.ts",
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
