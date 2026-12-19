# Glossary · agents, AI and LLMs

One definition of each term. Other docs, agents and skills link here instead of redefining them. In prose, never write "agent" alone: say **dev agent** or **runtime agent**.

| Term | Definition |
|---|---|
| **LLM** | A language model called through an API. A component, never a product feature by itself. |
| **AI feature** | A product capability a user sees that calls an LLM (for example agent-written reports). It is product behavior: it needs a spec and an ADR like any feature, plus an [Agent Record](../agents/README.md) for its prompts and model settings. |
| **Runtime agent** | An LLM loop that runs inside the product, with tools, a budget and a timeout (for example the report agent). It lives in `src/features/<f>/`. |
| **MCP tool** | A function the product exposes so an external LLM client can act on a user's data. Designed in ADR section 4.4 and listed in `docs/mcp/TOOLS.md`. |
| **Dev agent** | A Claude Code agent in `.claude/agents/` that builds the product (`staff`, `qa`, `backend`, ...). It never runs in production and never sees user data. |
| **Skill** | A reusable procedure in `.claude/skills/` that a dev agent or a human loads on demand (`/write-spec`, `/write-adr`, ...). |
| **Workflow** | The gated process in [`docs/WORKFLOW.md`](../WORKFLOW.md) that dev agents follow, from spec to merged pull request. |
| **Gate** | A named point in the workflow where a human decides: approve or revise. |
| **Scorecard** | The fixed rubric used to measure a workflow run (planned; see Agent Records). |
| **ADR** | Architecture Decision Record for product code and technical architecture (`docs/adr/`). Not used for changes to dev agents, skills or the workflow. |
| **AGR** | Agent Record: a short record of one change to the agent system (`docs/agents/records/`). |

## Which document do I write?

| Change | Document |
|---|---|
| Edit to a dev agent, skill, workflow, gate, tool permission or model pin | AGR |
| User-visible AI feature | spec, then ADR (as any feature), plus an AGR for its prompts and model settings |
| New runtime agent or new LLM provider | ADR (architecture, security) plus an AGR |
| New or changed MCP tool | ADR section 4.4, as today |
| Typo or wording fix in a doc that is not an agent or skill file | none, a normal pull request |
| Any wording change to an agent or skill file (prompts change behavior) | AGR, which may be a few lines |
