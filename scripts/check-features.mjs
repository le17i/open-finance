#!/usr/bin/env node
// Checks every folder in src/features:
//   - has a README.md (template: docs/templates/FEATURE_README.md)
//   - is registered with a level in scripts/feature-levels.cjs
// Usage: node scripts/check-features.mjs [root]   (root defaults to the repo root)
import { existsSync, readdirSync } from "node:fs"
import { createRequire } from "node:module"
import { join, resolve } from "node:path"

const require = createRequire(import.meta.url)
const levels = require("./feature-levels.cjs")
const root = resolve(process.argv[2] ?? ".")
const featuresDir = join(root, "src", "features")

const problems = []
const features = existsSync(featuresDir)
  ? readdirSync(featuresDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
  : []

for (const name of features) {
  if (!existsSync(join(featuresDir, name, "README.md"))) {
    problems.push(
      `src/features/${name}: missing README.md (copy docs/templates/FEATURE_README.md)`
    )
  }
  if (!(name in levels)) {
    problems.push(
      `src/features/${name}: no level in scripts/feature-levels.cjs`
    )
  }
}

if (problems.length > 0) {
  console.error(problems.map((p) => `✖ ${p}`).join("\n"))
  process.exit(1)
}
console.log(`✔ ${features.length} feature(s) checked`)
