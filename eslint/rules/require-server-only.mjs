// Server code must start with `import "server-only"` so a Client Component
// that imports it fails the build instead of shipping secrets or DB code.
/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: { description: 'Require `import "server-only"` in server files' },
    messages: {
      missing:
        'Server files must import "server-only" as their first import (see docs/ARCHITECTURE.md).',
    },
    schema: [],
  },
  create(context) {
    return {
      Program(node) {
        const has = node.body.some(
          (stmt) =>
            stmt.type === "ImportDeclaration" &&
            stmt.source.value === "server-only"
        )
        if (!has)
          context.report({
            node,
            loc: { line: 1, column: 0 },
            messageId: "missing",
          })
      },
    }
  },
}

export default rule
