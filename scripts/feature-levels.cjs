/**
 * Feature name → level in the feature graph (docs/ARCHITECTURE.md, section 3).
 * A feature may import only features on a LOWER level.
 * Add a feature here in the PR that creates its folder in src/features.
 */
module.exports = {
  workspaces: 0,
  authentication: 0,
  "user-settings": 0,
  wallets: 1,
  transactions: 2,
  statements: 3,
  budgets: 3,
  goals: 3,
  reports: 4,
  notifications: 5,
  onboarding: 6,
}
