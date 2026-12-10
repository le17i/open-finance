#!/usr/bin/env node
// Checks every folder in src/modules:
//   - has a README.md (template: docs/templates/MODULE_README.md)
//   - is registered with a level in scripts/module-levels.cjs
// Usage: node scripts/check-modules.mjs [root]   (root defaults to the repo root)
import { existsSync, readdirSync } from "node:fs"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"

const require = createRequire(import.meta.url)
const levels = require("./module-levels.cjs")
const root = resolve(process.argv[2] ?? ".")
const modulesDir = join(root, "src", "modules")

const problems = []
const modules = existsSync(modulesDir)
  ? readdirSync(modulesDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  : []

for (const name of modules) {
  if (!existsSync(join(modulesDir, name, "README.md"))) {
    problems.push(
      `src/modules/${name}: missing README.md (copy docs/templates/MODULE_README.md)`
    )
  }
  if (!(name in levels)) {
    problems.push(`src/modules/${name}: no level in scripts/module-levels.cjs`)
  }
}

if (problems.length > 0) {
  console.error(problems.map((p) => `✖ ${p}`).join("\n"))
  process.exit(1)
}
console.log(`✔ ${modules.length} module(s) checked`)
