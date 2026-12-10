// "use server" is allowed only at the top of a feature's actions.ts.
// Server Actions are public HTTP endpoints, so keeping them in one known file
// per feature makes them easy to find, review and audit.
const ALLOWED = /(^|\/)src\/features\/[^/]+\/actions\.ts$/

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        'Allow "use server" only in src/features/<feature>/actions.ts',
    },
    messages: {
      misplaced:
        '"use server" is only allowed in src/features/<feature>/actions.ts. Move this Server Action there (see docs/ARCHITECTURE.md).',
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename.replaceAll("\\", "/")
    if (ALLOWED.test(filename)) return {}
    const report = (node) => {
      for (const stmt of node.body ?? []) {
        if (
          stmt.type === "ExpressionStatement" &&
          stmt.directive === "use server"
        ) {
          context.report({ node: stmt, messageId: "misplaced" })
        }
      }
    }
    return {
      Program: report,
      "FunctionDeclaration > BlockStatement": report,
      "FunctionExpression > BlockStatement": report,
      "ArrowFunctionExpression > BlockStatement": report,
    }
  },
}

export default rule
