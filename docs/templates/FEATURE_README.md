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

## Structure

```
src/features/<feature>/
├── README.md
├── schemas.ts          # Zod contracts (single source of input/output types)
├── actions.ts          # Server Actions
├── queries.ts          # reads via Drizzle
├── components/         # UI (shadcn)
├── inngest/            # functions and events
├── emails/             # React Email templates
├── mcp/                # exposed MCP tools
└── __tests__/
```

Remove the lines that don't apply.

## Data

| Table | Description | RLS |
|---|---|---|
| | | owner = `auth.uid()` |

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
