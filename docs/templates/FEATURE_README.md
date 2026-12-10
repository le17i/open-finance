# <Feature name>

> **How to use:** copy to `src/features/<feature>/README.md` when the feature folder is created.
> The README describes **what exists in the code today**. The spec and ADR explain why; this file explains how to use and maintain it. Update it in the same PR that changes behavior (the QA agent blocks the PR if it is out of date).

| | |
|---|---|
| Spec | SPEC-XXX (<Linear link>) |
| ADRs | [ADR-NNNN](../../../docs/adr/NNNN-slug.md) |
| Owner | @ |
| Status | In development · Stable · Deprecated |

## What it does

One sentence from the user's point of view and a short list of capabilities.

## Overview diagram

Mermaid diagram of how the feature works today (key flow with `sequenceDiagram`, process with `flowchart`, statuses with `stateDiagram-v2`). Keep it in sync with the code; see `docs/DIAGRAMS.md`. Remove if the feature is too small to need one.

```mermaid
flowchart LR
  UI[Server Action] --> S[service.ts] --> Q[queries.ts] --> DB[(Postgres + RLS)]
```

## Structure

```
src/features/<feature>/
├── README.md
├── index.ts            # public (server): services and types
├── client.ts           # public (client): components and hooks
├── events.ts           # public: emitted event schemas
├── mcp.ts / jobs.ts    # public to the registries only
├── schemas.ts          # Zod contracts (single source of input/output types)
├── rules.ts            # pure business rules
├── service.ts          # use cases (ctx, input) → Result
├── queries.ts          # Drizzle, own tables only
├── actions.ts          # Server Actions
├── components/  emails/  mcp/  jobs/
```

Remove the lines that don't apply. See `docs/ARCHITECTURE.md` for the rules.

## Dependencies

| Level | Depends on (public doors) | Used by | Events emitted | Events handled |
|---|---|---|---|---|
| L? | | | | |

## Data

Add an `erDiagram` here when the feature owns more than one table.

| Table | Description | RLS |
|---|---|---|
| | | `is_member(workspace_id)` · scope via `can_see_wallet` |

## Entry points

| Type | Name | Description |
|---|---|---|
| Route | `/app/...` | |
| Server Action | `createX` | |
| Inngest event | `<feature>/<event>` | |
| Inngest cron | `<expression>` | |
| Email | `<template>` | |
| MCP tool | `<feature>_<verb>` | |

## Environment variables

| Name | Required | Purpose |
|---|---|---|

## Observability

| Signal | Name | Where to see it |
|---|---|---|
| Span | `<feature>.<action>` | |
| Metric | | |
| Alert | | runbook: |

Dashboard: <link>

## How to test

```bash
pnpm test src/features/<feature>      # unit + integration
pnpm test:db                           # RLS (pgTAP)
pnpm e2e e2e/<feature>.spec.ts         # Playwright
```

## Decisions and known limitations

- 

## Changelog

| Date | Change | PR |
|---|---|---|
