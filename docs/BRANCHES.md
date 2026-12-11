# Branch naming · Open Finance

Branches are named `<type>/<kebab-case-name>`, following the semantic-release types used in [`docs/COMMITS.md`](COMMITS.md).

| Prefix | Use for | Example |
|---|---|---|
| `feat/<feature-name>` | a new feature (the feature PR, which starts with its spec) and its small PRs | `feat/credit-card-statements` |
| `fix/<fix-name>` | a bug fix | `fix/budget-rounding` |
| `refactor/<refactor-name>` | a refactor with no behavior change | `refactor/period-helpers` |
| `chore/<setup-or-config-change>` | setup, config, tooling, docs, CI, dependencies | `chore/branch-naming` |
| `tests/<tests-or-specs-name>` | tests or specs added on their own | `tests/accounts-e2e` |

## Rules

- Lower case letters, digits and single hyphens only; no leading or trailing hyphen.
- One slash only. Do not nest (`feat/x/y`): Git cannot hold `feat/x` and `feat/x/y` together.
- Small PRs of a feature (see [`docs/PULL_REQUESTS.md`](PULL_REQUESTS.md#delivering-a-complex-feature-in-small-prs)) are `feat/<feature>-p<N>-<slug>`: the feature name, the ADR phase number, then what the delivery contains. It is still a valid `feat/<name>`.
- Allowed without the pattern: `main`, and branches created by tools: `dependabot/*` and `renovate/*`. AI agent sessions follow the convention like everyone else; they must not use `claude/*` or other tool-generated names.

- A technical ADR's branch (from `/write-adr`) is `<type>/adr-NNNN-<slug>`, with `<type>` one of `chore`, `refactor`, `fix`, `feat` (for example `refactor/adr-0007-logger-layer`); its small PRs append `-p<N>-<slug>`.
- The spec's branch is the feature branch, named from the spec id: `feat/<id>-<slug>` (for example `feat/spec-001-auth-workspaces`, `feat/lin-123-auth-workspaces`). A spec for a new feature goes on it (not `chore/` or `tests/`), and `staff` keeps using it for the ADR. See [`docs/SPEC_SOURCES.md`](SPEC_SOURCES.md).

## How it is enforced

| Where | What | How |
|---|---|---|
| Local, every push | current branch | husky `pre-push` hook runs `scripts/check-branch-name.mjs` |
| CI, every PR | PR head branch | `.github/workflows/branch-name.yml` |
| Tests | the rule itself | `tests/architecture/branch-name.test.mjs` (part of `pnpm test:architecture`) |

Check a name by hand: `node scripts/check-branch-name.mjs <name>`.
