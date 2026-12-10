/**
 * Commit message lint rules. See docs/COMMITS.md.
 *
 * Format: <gitmoji> <type>(<scope>)?: <subject>
 * Example: ✨ feat(accounts): add credit card statement closing
 *
 * @type {import('@commitlint/types').UserConfig}
 */
const config = {
  extends: ["gitmoji"],
}

export default config
