# Spec sources · Open Finance

A spec can live in one of two places. The mode is set once in [`.claude/workflow.json`](../.claude/workflow.json) (`"specSource"`), and both `/write-spec` and the `staff` agent read it. The default is `repo`. A user can also override it for one run by saying so ("write this spec in Linear").

| `specSource` | Spec lives in | `/write-spec` produces | `staff` starts from |
|---|---|---|---|
| `repo` (default) | `docs/specs/SPEC-NNN-<slug>.md` | the spec file, on a new `feat/<feature>` branch, plus a **draft PR** | the spec id: `staff SPEC-001` finds the branch and draft PR `/write-spec` created |
| `linear` | a Linear Project or Issue | the spec as the Linear description, no spec file | the Linear id: `staff LIN-123`, which creates the branch and PR |

Linear is the first adapter. Another product tool (Jira, Notion, ...) can be added by describing the same five operations under "Adapter contract" and listing it in `workflow.json`.

## Starting `staff`

`/write-spec` never calls `staff`: the human approval of the spec sits between the two steps.

- **`repo` mode: start from the branch `/write-spec` created.** Run `staff SPEC-001`. `staff` does not use whatever branch is checked out: it finds `feat/spec-001-*` on the remote (`git ls-remote --heads origin 'feat/spec-001-*'`) and the open draft PR on it, checks the branch out and continues there. It never creates a second branch or PR. If it finds no branch or PR, or more than one, it stops and asks.
- **`linear` mode: start from the ticket id.** There is no branch or PR yet. Run `staff LIN-123`; it fetches the spec from the tool, **creates the branch and the draft PR**, and links back.

```bash
claude --agent staff
> staff SPEC-001              # repo mode: finds feat/spec-001-*, continues on it
> staff LIN-123               # linear mode: creates feat/lin-123-<slug> and the PR
```

**Branch name:** `feat/<id>-<slug>` with the id in lower case and a short kebab-case slug: `feat/spec-001-auth-workspaces`, `feat/lin-123-auth-workspaces`. In `repo` mode `/write-spec` creates it; in `linear` mode `staff` does. Small PRs append `-p<N>-<slug>` (`feat/spec-001-auth-workspaces-p1-schema`). Wherever these docs write `feat/<feature>`, they mean this name.

## One branch, one PR, from spec to merge

In both modes the feature has **one branch (`feat/<feature>`) and one feature PR**. Only the moment the PR is created differs.

```mermaid
flowchart TD
  A[idea] --> B{specSource}
  B -- repo --> C["/write-spec: spec file on feat/feature + draft PR"]
  B -- linear --> D["/write-spec: spec in Linear, status Ready for ADR"]
  D --> E["staff LIN-123: reads the spec, creates feat/feature + draft PR"]
  C --> F["staff: adds the Draft ADR to the same branch"]
  E --> F
  F --> G{human approves ADR}
  G -- yes --> H["staff: ADR Accepted, PR stays draft"]
  H --> I["small PRs into feat/feature"]
  I --> J["audit, feature PR ready for review, human merge"]
```

## Designs

A feature with UI can have a design, produced by `/write-design <id>` that the human calls manually once the spec is written (`docs/WORKFLOW.md`, step 1b). It is a prototype in Claude Design (private to its owner) plus a handoff that agents implement. It follows the spec's mode and uses the same number (SPEC-012 has DES-012).

| `specSource` | Handoff lives in | `/write-design` does | `staff` reads it from |
|---|---|---|---|
| `repo` | `docs/designs/SPEC-NNN-<slug>/` (`handoff.md`, `mock-data.json`, `prototype/`) on `feat/<id>-<slug>` | commits it on the spec's branch (`📝 docs(design): add DES-NNN <feature>`) and adds `Design: <path>` to the draft PR body; no new branch or PR | the folder on the feature branch |
| `linear` | a Linear document titled `DES-NNN: <feature>`, attached to the issue with `mock-data.json` | creates the document and links it to the issue; no branch, no repo file | the issue's attachments (`fetch-spec` includes linked documents) |

The prototype's link never goes into the repository (it is public); in `linear` mode it may go in the Linear document. `staff` never creates a design. If the spec has a web UI and no design exists, it reports that and continues. In `linear` mode, only the Linear id goes into the repo, as for the spec.

## Repo mode

1. `/write-spec` interviews the user and writes `docs/specs/SPEC-NNN-<slug>.md`, as today.
2. It then creates the branch `feat/spec-NNN-<slug>` from `main` (see "Starting `staff`"; kebab-case, [`docs/BRANCHES.md`](BRANCHES.md)), commits the spec as `📝 docs(spec): add SPEC-NNN <feature>`, pushes and opens a **draft PR** against `main`.
   - Title: the title the finished feature will have, per [`docs/COMMITS.md`](COMMITS.md), for example `✨ feat(workspaces): add auth and workspaces`.
   - Body: [`.github/PULL_REQUEST_TEMPLATE/feature.md`](../.github/PULL_REQUEST_TEMPLATE/feature.md): the feature name as heading, a short description with the spec link and `ADR: pending`, the phases table ("Defined by the ADR" until the ADR exists), the spec details and the preview link ("Not available yet").
   - It never contains session or thread links, emails or other private data ([`docs/PULL_REQUESTS.md`](PULL_REQUESTS.md#public-repository)).
3. The spec is reviewed in that PR. Review comments change the spec file; its status goes `Draft` → `In review` → `Ready for ADR`.
4. `staff` continues **on the same branch and PR**: it commits the Draft ADR (`📝 docs(adr): add NNNN <slug>`) and, once a human approves, the status change to `Accepted`. It does not open a second PR and does not rename the branch.
5. Small PRs are based on `feat/<feature>`, as before.

## Linear mode

1. `/write-spec` interviews the user and writes the spec in the template format into a Linear Project (or parent Issue) description. It creates **no branch and no PR**, and nothing in the repo. It asks before creating anything in Linear, and sets the status to `Ready for ADR` when the checklist passes.
2. The user starts the feature with `staff <id>` (for example `staff LIN-123`), after approving the spec. `staff` then:
   1. fetches the spec from Linear (issue or project, description, comments, linked documents) and checks the §14 checklist; if it is not `Ready for ADR` it stops and says what is missing;
   2. creates `feat/lin-123-<slug>` from `main`, the slug derived from the spec title (if a `feat/lin-123-*` branch already exists, it uses it);
   3. writes the Draft ADR with `Spec: LIN-123` in its metadata and commits it;
   4. opens the **draft feature PR** with `Spec: LIN-123` in the body, and stops for approval as usual (Phase A ends with the PR open, not only with a branch);
   5. links back: attaches the PR to the Linear issue and comments with the PR link and the ADR path, moves the issue to its "in progress" state, and creates one Linear issue per ADR phase (ADR section "Linear issues");
   6. after each merged small PR, moves the matching Linear issue forward.
3. Only the Linear **id** goes into the repo (`LIN-123`), never the private spec text beyond what the ADR needs, and never a link that needs a private login unless the team accepts that. In a public repo, refer to the spec by id.

## Adapter contract

An adapter is a short description of how to do five things with the product tool:

| Operation | Linear |
|---|---|
| `create-spec` (used by `/write-spec`) | create a Project or Issue with the spec as description |
| `fetch-spec <id>` (used by `staff`) | read the issue or project, its comments and linked documents |
| `link-pr <id> <PR>` | create an attachment on the issue with the PR URL and add a comment |
| `attach-design <id> <document>` (used by `/write-design`) | create a document with the design and attach it to the issue, with a comment |
| `update-status <id> <state>` | move the issue between states (`Ready for ADR`, `In progress`, `In review`, `Done`) |

If the tool is unavailable (no connector or no access), the agent stops and asks; it never guesses the spec from memory.

## Configuration

`.claude/workflow.json`:

```json
{
  "specSource": "repo",
  "adapters": { "linear": { "idPattern": "^[A-Z][A-Z0-9]*-\\d+$" } }
}
```

- `specSource`: `repo` or `linear`.
- `adapters.<tool>.idPattern`: how `staff` recognizes an id given as its argument. An argument matching `SPEC-\d+` is always a repo spec; one matching an adapter pattern is fetched from that tool.
- The Linear connector must be available to the agent in Linear mode. Team, project and state names are asked once and then taken from Linear, not stored in the repo.
