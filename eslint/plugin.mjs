import requireServerOnly from "./rules/require-server-only.mjs"
import useServerLocation from "./rules/use-server-location.mjs"

/** Local ESLint rules for Open Finance. Documented in docs/ARCHITECTURE.md. */
const plugin = {
  meta: { name: "eslint-plugin-open-finance" },
  rules: {
    "require-server-only": requireServerOnly,
    "use-server-location": useServerLocation,
  },
}

export default plugin
