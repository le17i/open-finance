// Proves the import graph rules in .dependency-cruiser.cjs.
// The fixture project marks each forbidden import with a "// VIOLATION <rule>"
// comment; this test runs dependency-cruiser on it and expects exactly those
// violations, so a rule that silently stops working fails the test.
import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { createRequire } from "node:module"
import { join, relative } from "node:path"
import { test } from "node:test"
import { cruise } from "dependency-cruiser"

const require = createRequire(import.meta.url)
const repoRoot = join(import.meta.dirname, "..", "..")
const fixtureRoot = join(import.meta.dirname, "fixtures", "graph")
const config = require(join(repoRoot, ".dependency-cruiser.cjs"))

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? walk(join(dir, entry.name)) : [join(dir, entry.name)]
  )
}

/** "<rule> <from>" for every `// VIOLATION <rule>` comment in the fixtures. */
function expectedViolations() {
  const expected = []
  for (const file of walk(join(fixtureRoot, "src"))) {
    const from = relative(fixtureRoot, file).replaceAll("\\", "/")
    for (const match of readFileSync(file, "utf8").matchAll(
      /\/\/ VIOLATION ([\w-]+)/g
    )) {
      expected.push(`${match[1]} ${from}`)
    }
  }
  return expected.sort()
}

test("dependency-cruiser reports exactly the marked violations", async () => {
  const cwd = process.cwd()
  process.chdir(fixtureRoot)
  try {
    // The fixture has no tsconfig and uses relative imports only.
    const options = { ...config.options }
    delete options.tsConfig
    delete options.exclude
    const result = await cruise(["src"], {
      ...options,
      ruleSet: { forbidden: config.forbidden },
      validate: true,
    })
    const actual = result.output.summary.violations
      .map((v) => `${v.rule.name} ${v.from}`)
      .sort()
    assert.deepEqual([...new Set(actual)], [...new Set(expectedViolations())])
  } finally {
    process.chdir(cwd)
  }
})
