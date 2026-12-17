// Route Handlers are public HTTP endpoints, so they exist only at the
// documented places: the OAuth callback, MCP, Inngest and webhooks.
const ALLOWED =
  /(^|\/)src\/app\/(auth\/callback|api\/mcp|api\/mcp\/oauth-protected-resource|api\/inngest|api\/webhooks\/[^/]+)\/route\.ts$/
const ROUTE_FILE = /(^|\/)src\/app\/(.*\/)?route\.(ts|js)x?$/

/** @type {import("eslint").Rule.RuleModule} */
const rule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Allow Route Handlers only at auth/callback, api/mcp (and its oauth-protected-resource discovery route), api/inngest and api/webhooks",
    },
    messages: {
      misplaced:
        "Route Handlers are only allowed at src/app/auth/callback, api/mcp, api/inngest and api/webhooks/<name>. Use a Server Action instead (see docs/ARCHITECTURE.md).",
    },
    schema: [],
  },
  create(context) {
    const filename = context.filename.replaceAll("\\", "/")
    if (!ROUTE_FILE.test(filename) || ALLOWED.test(filename)) return {}
    return {
      Program(node) {
        context.report({ node, messageId: "misplaced" })
      },
    }
  },
}

export default rule
