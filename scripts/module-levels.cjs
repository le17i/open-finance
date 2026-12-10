/**
 * Module name → level in the module graph (docs/ARCHITECTURE.md, section 3).
 * A module may import only modules on a LOWER level.
 * Add a module here in the PR that creates its folder in src/modules.
 */
module.exports = {
  workspaces: 0,
  wallets: 1,
  transactions: 2,
  statements: 3,
  budgets: 3,
  goals: 3,
  reports: 4,
  notifications: 5,
}
