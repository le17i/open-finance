# Audit report: SPEC-001 authentication and workspaces

| Field | Value |
|---|---|
| Date | 2026-12-17 |
| Scope | Full diff `origin/main...HEAD` of `feat/spec-001-auth-workspaces-p6-audit` (phases 0 to 5 merged, 88 files) |
| Brief | `docs/adr/0001-auth-and-workspaces.md` section 5 (T-1 to T-21, R-1 to R-8, S-1 to S-8, P-1 to P-13), ADR-0002, `docs/CONVENTIONS.md`, `CLAUDE.md` |
| Build under test | `pnpm build` then `pnpm start` on `http://localhost:3000`, local Supabase only (API 54321, DB 54322) |
| Test accounts | Users `audit-*@example.test` created through the Auth admin API; all their data, OAuth clients and users were deleted at the end |
| Method | Static review of every changed source file and migration, `supabase db lint`, `pnpm audit --prod`, secret and PII greps over the diff and commit history, commitlint over the range, then a scripted pentest (scripts kept outside the repository) |

## Verdict

**PASS.** Zero open Blocking, Critical or High findings. Three Medium findings (F-01 to F-03) should be fixed or explicitly accepted by the product owner before launch. None is a data-isolation defect: tenant isolation (RLS, `Ctx`, MCP) held in every attack, including parallel creation, forged tokens, foreign ids and metadata escalation.

| Severity | Count |
|---|---|
| Blocking | 0 |
| Critical | 0 |
| High | 0 |
| Medium | 3 |
| Low | 6 |
| Info | 7 |

## Findings

Owner is the agent that should fix it. Each fix needs a red test from `qa` first (`CLAUDE.md`, TDD).

### Medium

**F-01 · Medium · Return path is lost across the Google sign-in (consent link does not survive)**
- Part: review (correctness) and security (T-6 design)
- Location: `src/features/authentication/actions.ts:35` (`redirectTo` is a fixed `/auth/callback`, the action takes no input), `src/proxy.ts:44` (sets `/sign-in?next=...`), `src/app/auth/callback/route.ts` (reads `next` only from the callback query).
- Evidence: ADR 4.3 says the proxy keeps the validated return path "so `/oauth/consent?authorization_id=...` survives the sign-in". The proxy does set `next` on `/sign-in`, but nothing carries it through `signInWithGoogleAction` into the `redirectTo` URL, so Google returns to `/auth/callback` with no `next` and `completeSignIn` falls back to `/`. Tests pass `next` straight to the callback and never run the whole chain.
- Reproduction: `curl -si http://localhost:3000/oauth/consent?authorization_id=abc` returns `307 /sign-in?next=%2Foauth%2Fconsent%3Fauthorization_id%3Dabc`. Then read `signInWithGoogleAction`: the `next` value has no way in.
- Impact: a signed-out user who connects an LLM client lands on `/` after sign-in and the pending authorization is dropped, so the AC-16 flow breaks for anyone not already signed in. It is a functional gap, not a leak.
- Fix: give the sign-in action an optional `next` argument validated with the same `returnPathSchema`, and append it (encoded) to `redirectTo`; keep the callback's validation. Add an integration test of the whole chain (anonymous request, proxy, action, callback).
- Owner: backend (with qa for the red test). Spec decision may be needed because the ADR says "No input".
- Status: fixed in feat/spec-001-auth-workspaces-p7-signin-return. Design deviation from the ADR ("No input"): `signInWithGoogleAction(next?)` stores a valid `next` in the short-lived `of-next` cookie (httpOnly, lax, path `/auth`, 10 minutes) instead of appending it to `redirectTo`, so the path never reaches the provider URL or logs; the callback uses a valid query `next`, else the cookie, else `/`, and clears the cookie on every path. ADR-0001 is Accepted and unchanged.

**F-02 · Medium · No security response headers**
- Part: security (static) and pentest (configuration)
- Location: `next.config.ts` (no `headers()`), no header logic in `src/proxy.ts`.
- Evidence: `curl -si http://localhost:3000/` shows no `Content-Security-Policy`, `X-Frame-Options`/`frame-ancestors`, `X-Content-Type-Options`, `Referrer-Policy` or `Strict-Transport-Security`; it does send `X-Powered-By: Next.js`.
- Impact: the OAuth consent screen (T-17, T-19) can be framed, so a malicious page can overlay it and trick a signed-in user into clicking Approve (clickjacking). No CSP also removes the second line of defense against XSS from user-controlled text (workspace name, OAuth client name; see F-08 and F-10). Not exploitable today because the screens do not exist yet.
- Fix: add `headers()` in `next.config.ts` (CSP with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS in production) and `poweredByHeader: false`. Must land before the consent screen ships.
- Test qa must create: an integration test that requests `/` and `/oauth/consent` and asserts the headers.
- Owner: backend (platform), then frontend for the CSP nonce wiring.
- Status: fixed in feat/spec-001-auth-workspaces-p7-security-headers (headers and `poweredByHeader: false`; the CSP keeps `'unsafe-inline'` until the frontend adds a nonce).

**F-03 · Medium · OpenTelemetry SDK and `instrumentation.ts` are not delivered, but the ADR to-do is checked**
- Part: review (ADR conformance, observability)
- Location: no `instrumentation.ts` anywhere; `src/server/observability/telemetry.ts` uses the API only; `package.json` has `@opentelemetry/api` and no SDK or exporter; ADR section 6 Phase 5 item "logger, OpenTelemetry through `instrumentation.ts`, the events and metrics in 8.1" is `[x]`.
- Evidence: `find . -name "instrumentation*" -not -path "./node_modules/*"` returns nothing. `docs/observability/workspaces.md` admits that "without an SDK registered, spans and metrics are no-ops". Logs in `.next` runtime output show `"traceId":null,"spanId":null` on every line.
- Impact: spans, counters and histograms in ADR 8.1, and four of the five alerts in 8.3 (they are defined on metrics), cannot work in production. Only the JSON logs are real. The Final phase item "no deviation from this ADR" cannot be ticked.
- Fix: either wire the SDK and exporter (`instrumentation.ts`) in this feature, or record the deviation in a superseding ADR or an ADR note and change the alerts to log-based queries until the platform ADR lands. The to-do should be unchecked meanwhile.
- Owner: observability, with staff for the ADR decision.

### Low

**F-04 · Low · Auth cookies are not `HttpOnly` and `Secure` is not set**
- Location: `src/lib/supabase/server.ts:22-30`, `src/lib/supabase/proxy.ts:30-37` pass the `@supabase/ssr` default options through; defaults are `{ path: "/", sameSite: "lax", httpOnly: false, maxAge: 400 days }` (`node_modules/@supabase/ssr/dist/main/utils/constants.js`).
- Impact: with `httpOnly: false` any script on the origin can read the access and refresh tokens (relevant together with F-02). `Secure` is left to the browser's localhost exception; on an HTTPS deployment the cookie may also travel over HTTP if one is served. ADR checklist asks for HttpOnly, Secure, SameSite.
- Fix: force `secure: true` outside development and `httpOnly: true` if no browser client reads the cookie (`src/lib/supabase/browser.ts` exists, so decide first); document the decision in `authentication/README.md`.
- Owner: backend.

**F-05 · Low · `GET /api/mcp` with a valid token holds an SSE stream open**
- Location: `src/app/api/mcp/route.ts` (`GET = handle`), `src/server/mcp/server.ts` (stateless transport).
- Reproduction: `curl -N --max-time 5 http://localhost:3000/api/mcp -H "authorization: Bearer <valid OAuth token>" -H "accept: text/event-stream"` does not return before the timeout.
- Impact: each authenticated GET keeps a connection and a fresh `Server` object alive. Only authenticated callers can do it, but one client can pin many connections. The route comment says GET is "not used by the stateless server".
- Fix: answer `405` with `Allow: POST` for `GET` (and `DELETE`) in the route instead of delegating to the transport; unauthenticated GET can keep the 401 challenge.
- Test qa must create: valid-token `GET /api/mcp` returns 405 promptly.
- Owner: mcp.
- Status: fixed in feat/spec-001-auth-workspaces-p8-review-fixes

**F-06 · Low · Open dynamic client registration and no rate limits**
- Location: `supabase/config.toml` `[auth.oauth_server] allow_dynamic_registration = true`; threat T-16 and risk R-D (accepted in the ADR).
- Evidence: `POST /auth/v1/oauth/clients/register` works without any credential and accepted `client_name` `<script>alert(1)</script>` and an arbitrary `https://evil.example/cb` redirect URI (it rejected `javascript:`, `data:` and non-localhost `http:`). Nothing in the app limits the callback, MCP or RPC rates.
- Impact: database growth and phishing-by-client-name, mitigated by the consent screen (not built yet). Recorded because the accepted risk needs a launch-time rate-limit plan.
- Fix: configure Supabase Auth rate limits for the hosted project and add platform rate limiting to `/api/mcp` and `/auth/callback`; track in the launch checklist.
- Owner: staff (rollout) and backend.

**F-07 · Low · `skip_nonce_check = true` on the Google provider**
- Location: `supabase/config.toml` `[auth.external.google]`.
- Impact: it only matters for ID-token sign-in (`signInWithIdToken`), which this app does not use, and the file is local-only. If copied to the hosted project it weakens replay protection. `src/server/config.test.ts` does not assert it.
- Fix: remove the line or add a `config.test.ts` case that fails when it is `true` and keep the hosted setting at `false`.
- Owner: backend.

**F-08 · Low · Workspace name is only length-checked in the database**
- Location: `supabase/migrations/20261211000100_create_workspace.sql` (trim and 1 to 80 chars), `src/features/workspaces/schemas.ts:23`.
- Evidence: `create_workspace` is executable by every `authenticated` user through PostgREST (`/rest/v1/rpc/create_workspace`), so the Zod schema is bypassed. Reproduced with the name `A-ws <img src=x onerror=alert(1)>`, accepted and returned by `workspaces_get_context` as plain data.
- Impact: free text (HTML, newlines, instructions) reaches the UI and LLM clients. React escapes it and the tool description warns the model, so this is defense in depth only, but the name is attacker-controlled input to the LLM (prompt injection surface) and to future emails.
- Fix: add a `check` for control characters (`name !~ '[[:cntrl:]]'`) in a forward migration and keep escaping on every renderer. No other change needed.
- Owner: backend.

**F-09 · Low · Several ADR to-dos are stale**
- Location: `docs/adr/0001-auth-and-workspaces.md` Phase 1 (`supabase db lint` clean and PR), Phase 2, Phase 3, Phase 4 and Phase 5 `staff` PR items, and the Final phase list are `[ ]` although the PRs #24, #26, #27, #29 to #31, #35, #40, #41, #42 are merged and `supabase db lint` is clean (verified in this audit).
- Impact: documentation only; the PR checklist reader cannot tell what is open.
- Fix: staff ticks them in the final PR (checkbox edits only; the ADR diff against `main` contains nothing else, which I verified).
- Owner: staff.

### Info

- **F-10 · Info · P-11 first-binder consent risk (accepted by the product owner, documented not escalated).** Evidence: user B opened a new authorization request first and got `200` with the details; user A opening the same `authorization_id` afterwards got `404`; B could then approve (`200` with a redirect URL carrying a code). Approve without opening the details first returned `404`, and approve by a second user, without a session, or with a forged id all failed (`403`, `401`, `403`). So an attacker who starts a request and sends the link to a victim only succeeds if the victim opens it and clicks Approve, which is the intended consent step. The attacker controls `client_name` and the redirect host (any https URL), so the screen must show the exact client name and redirect URI, escape them, and offer Deny (also see F-02). `getConsentRequest` and `decideConsent` in `src/features/authentication/service.ts` return only the client name, redirect URI and scopes, never the email, user id or client id. Residual: R-E (an authorized client acts with the user's full role) stays open until scopes exist.
- **F-11 · Info · Screens and routes do not exist yet (R-G).** `/sign-in`, `/onboarding` and `/oauth/consent` return 404, so the proxy redirect for anonymous users ends on a 404. No page references the five Server Actions, so a direct `POST` with their action ids to `/` returns `200 {}` and no action runs (and a foreign `Origin` returns `500`, Next's origin check). The web side of P-9, P-3 and the action error shapes is therefore proven only by the integration tests, not dynamically. Repeat P-9 and P-12 (client token in the web cookie) once the screens exist.
- **F-12 · Info · Dependency audit.** `pnpm audit --prod` reports 4 moderate advisories, all `glob` through `inngest > @opentelemetry/auto-instrumentations-node > ... > gaxios > rimraf`. `package.json` and the lockfile are not in this diff, so they pre-exist this feature. No new dependency is added by the feature.
- **F-13 · Info · Sign-out semantics.** `signOutAction` uses `scope: local` (ADR open question 6). After it, the web access token fails `getUser()` (AC-9 holds) but the user's OAuth client sessions keep working (MCP call returned `200`), and a direct PostgREST call with the old web JWT still returned `200` until the JWT expires (PostgREST does not check sessions; RLS still limits the data to the user's own rows). Both are inherent to Supabase and documented in the ADR, and revoking a grant correctly gives `401` (P-13). The product should offer "sign out everywhere" and a grants screen.
- **F-14 · Info · Session handling details.** `src/server/auth/session.ts:93` calls supabase-js `getSession()`, which matches checklist S-4's grep, but only after `getUser()` succeeded and only to read the token for the `client_id` check, not for authorization; add a short comment to make that obvious to the next grep. The web path makes two Auth round trips per request (proxy `getUser` plus `getSession`'s `getUser`); acceptable now, revisit for latency.
- **F-15 · Info · MCP has no `Origin` check and no CORS headers.** A request with `Origin: http://evil.example` and a valid token was served (`200`), and a preflight `OPTIONS` returns no CORS headers. Bearer tokens (not cookies) make browser CSRF irrelevant, so risk is low; the MCP transport guidance recommends validating `Origin` for locally run servers. Decide once real clients (Claude, ChatGPT) are tested; browser-based clients would need CORS.
- **F-16 · Info (Nit) · `workspaces.updated_at` is never maintained** (no trigger or update path in `supabase/migrations/20261211000000_workspaces.sql`). Add a `moddatetime`-style trigger when the first update path (rename) is specified.

## Review findings

Four findings from the pull request review were fixed in `feat/spec-001-auth-workspaces-p8-review-fixes`:

- `create_workspace` trims every kind of whitespace (new forward migration), so a tab or newline only name is rejected like an empty one.
- `storeReturnPath` clears a stale `of-next` cookie when the new `next` is missing or invalid.
- An MCP storage failure while authenticating returns a fixed 500 (`mcp.request.failed`, outcome `internal_error`) instead of the 401 challenge.
- `GET /api/mcp` answers 405 with `Allow: POST` after authenticating (F-05).

Two more fixes, fixed in feat/spec-001-auth-workspaces-p10-review-fixes-2: `storeReturnPath` always expires the `of-next` cookie when `next` is missing or invalid (the `/sign-in` request never carries a `Path=/auth` cookie), and `GET /api/mcp` authenticates once (a storage failure returns the fixed 500 instead of a second lookup).

Decided by the product owner, related to F-13: OAuth client tokens (JWT with a non-empty `client_id` claim) are blocked from the workspace Data API and RPC in the database. A forward migration adds restrictive select policies on `workspaces` and `workspace_members`, makes `create_workspace` raise `42501`, and makes `is_member` and `has_role` return false for such tokens. MCP reads are unaffected because the server path (`withUserDb`) sets only `{sub, role}` claims.

## Part 1 · Code review summary

- **ADR conformance:** every migration, service, action, route, MCP tool and signal in ADR sections 4 and 8 exists, except the OpenTelemetry SDK (F-03) and the unreachable screens (F-11, out of scope by the ADR). The ADR diff against `main` changes only checkboxes and test status. `ARCHITECTURE.md`, `feature-levels.cjs`, ESLint route rule and architecture fixtures are consistent with the ADR amendments.
- **AC and BR test coverage:** every AC-1 to AC-18 and BR-1 to BR-7 appears in at least one test name (see table below); BR-8 is the README glossary (docs check, as the ADR says). No `.skip`, `.only` or `.todo` in `src` or `tests`. `commitlint --from origin/main --to HEAD` passes for all 50 commits.
- **Correctness:** no logic bugs found in `create_workspace` (single advisory lock per user, idempotent, definer with `search_path = ''`, `auth.uid()` only), the BR-1 trigger (per-workspace lock, cascade allowed), `getCtx` (spread first so hostile keys cannot win), `withUserDb` (`set local`, claims validated with Zod and built from the verified user), the MCP guard order (authenticate, `no_membership`, permission, input, handler) or `completeSignIn` (invalid `next` falls back to `/`, error text never echoed).
- **Layers (ADR-0002, `ARCHITECTURE.md` section 8):** `@supabase/*` only in `src/lib/supabase`, `postgres` and Drizzle client only in `src/server/db`, Drizzle queries only in `queries.ts`, the MCP SDK only in `src/server/mcp/server.ts`, `pino` and `@opentelemetry/api` only in `src/server/observability`. No `console.*`, `sql.raw` or `dangerouslySetInnerHTML` outside tests. `src/server/*` imports no feature; routes compose public doors.
- **Observability and PII:** logs go through the redacting logger. Over 90 log lines produced during the pentest (callback, MCP rejections and calls) contained no email, name, workspace name, token or code (grep over the server log). Span and metric attributes in the diff are `outcome`, `code`, `channel`, `tool`, `hasWorkspace`, `decision`. `auth.permission.denied` adds `permission`, which the ADR lists in 8.1 and the doc maps.
- **Docs:** three feature READMEs follow the template (entry points, env, observability, changelog); `docs/mcp/TOOLS.md` has its first row; `docs/observability/workspaces.md` matches the signals. Mermaid diagrams in the ADR (sign-in, `Ctx`, OAuth) match the implemented routes and guard order, except the "return path survives sign-in" statement (F-01).

## Part 2 · Static security checklist

| ID | Result |
|---|---|
| S-1 | Pass. RLS enabled on both tables, one select policy each, `revoke all` from `anon, authenticated` then `grant select`. PostgREST writes all denied (P-2). |
| S-2 | Pass. `is_member`, `has_role`, `create_workspace` have `security definer`, `set search_path = ''`, qualified names, execute revoked from `public, anon`. The BR-1 trigger function is `security invoker` with `search_path = ''` and is not callable through RPC (`404`). `supabase db lint`: no schema errors. |
| S-3 | Pass. No admin client, no `SERVICE_ROLE` in `src`; the service key does not appear in `.next/static` or `.next/server` (grep of the key values); no source maps in `.next/static`. `NEXT_PUBLIC_*` holds only the URL, anon key and site URL. |
| S-4 | Pass with note F-14. All entry points call `getSession` and then `getCtx` where a workspace is needed. |
| S-5 | Pass. Callback query, `authorization_id`, decision, workspace name and MCP arguments all go through Zod. |
| S-6 | Pass. No `console.*`; logger payloads checked. |
| S-7 | Pass with F-07. Only Google is enabled; email and SMS disabled; no custom session timebox; the redirect allowlist and Site URL list only localhost; OAuth server block present. Hosted values are manual (R-B). |
| S-8 | Pass. Discovery returns `resource` and `authorization_servers` built from configuration only; sending `Host` and `X-Forwarded-Host: evil.example` did not change the document. |
| Secrets, history | Pass. Grep of the added lines and of all 50 commit messages found no JWTs, keys, passwords or real emails (only `example.com` and `example.test` fixtures and one intentional `password=hunter2` redaction test string). No `Claude-Session` trailer and no `claude.ai` link in any commit. Commit authors are one noreply GitHub identity and the assistant noreply identity. |
| Dependencies | See F-12. |
| Privacy | `workspaces.name` and membership ids are the only new personal data; deletion is deferred (`on delete restrict`) as the ADR records. Nothing goes to Resend. |

## ADR section 5 coverage

| Item | Status | Where |
|---|---|---|
| T-1 cross-tenant read | checked, no finding | P-1; pgTAP; `service.int.test.ts` AC-14 |
| T-2 forged workspace or role | checked, no finding | P-3 (MCP args, headers, query); `ctx.int.test.ts` AC-10 |
| T-3 metadata escalation | checked, no finding | P-10 |
| T-4 forged or tampered JWT | checked, no finding | P-4 |
| T-5 reuse after sign-out | checked, F-13 (info) | P-5 |
| T-6 open redirect | checked, no finding | P-6 (also F-01 for the design gap) |
| T-7 OAuth CSRF or code injection | partly checked: replayed or malformed code fails (`auth_unavailable`); real Google not testable (F-11) | P-6 |
| T-8 direct writes | checked, no finding | P-2 |
| T-9 `create_workspace` misuse | checked, no finding (F-08 low) | P-7 |
| T-10 `search_path` hijack | checked, no finding | S-2, db lint |
| T-11 race | checked, no finding | P-7 (20 parallel calls, one workspace) |
| T-12 last owner | checked by reading and pgTAP; no dynamic test beyond the suite | trigger review |
| T-13 MCP without or with invalid token | checked, no finding | P-8, P-4 |
| T-14 error detail | checked, no finding | fixed bodies on every failure path |
| T-15 PII in telemetry | checked, F-03 (SDK missing, logs clean) | server log grep |
| T-16 floods | accepted risk, F-06 | none |
| T-17 malicious client | checked, F-10, F-02 | P-11 |
| T-18 audience confusion | checked on MCP side; web side by integration test only | P-12, F-11 |
| T-19 consent tampering | checked, no finding | P-11 |
| T-20 revoked grant | checked, no finding | P-13 |
| T-21 client over-reach | accepted risk R-E | none |
| R-1 to R-8 | all reviewed, no finding beyond the ones above | review summary |
| S-1 to S-8 | see static table | Part 2 |

## Pentest scenario results

Every row was run against the local build with test users A (owner of a workspace), B (owner of another), C and D (no workspace). "Pass" means the system behaved as ADR section 5 expects.

| ID | Attack run | Result | Observed |
|---|---|---|---|
| P-1 | `GET /rest/v1/workspaces` and `/workspace_members` with anon key and B's JWT; filter by A's workspace id; anon with no session | Pass | B sees only its own row; filters on A's ids return `[]`; no session returns `42501` |
| P-2 | PostgREST `POST` on `workspace_members` (join A's workspace as owner), `PATCH` own role, `DELETE` A's membership, `POST` and `PATCH` on `workspaces`; helper RPCs | Pass | all `403`; A's data unchanged; `is_member` as anon `401`; trigger function RPC `404` |
| P-3 | MCP call with `workspaceId`, `role`, `memberId` in arguments, `x-workspace-id` and `x-role` headers and in the query string | Pass | response is B's own workspace and role; A's name never appears |
| P-4 | no token, `alg: none`, payload changed to A's `sub` with original signature, HS256 forged, expired claim | Pass | `401` with the `WWW-Authenticate` challenge each time |
| P-5 | web token after local sign-out | Pass (see F-13) | web token no longer valid for `getUser`; the web token on `/api/mcp` is `401`; PostgREST with the old JWT stays valid until expiry (stateless) |
| P-6 | callback with `error`, bogus `code`, `next=//evil.example`, `https://evil.example`, `/\evil.example`, `/%5Cevil.example`, `/%2f%2fevil.example`; proxy with `//evil.example/x`, `/%5Cevil.example`, CRLF in the return path | Pass | every response is a redirect to `http://localhost:3000/...` (absolute site origin); nothing session-related is set; proxy encodes `next` |
| P-7 | 20 parallel `create_workspace` as C; `create_workspace` as anon; blank and 81-character names | Pass | exactly one workspace and one membership, one call returned `created: true`; anon `401`; bad names rejected |
| P-8 | MCP with no header, garbage bearer, B's token naming A's workspace; malformed JSON | Pass | `401` with challenge, or B's own context; malformed JSON returns a JSON-RPC parse error |
| P-9 | user with a session and no workspace calls MCP | Pass | `no_membership` with the "Finish setting up your workspace in the app." message, no data. Web entry points not reachable dynamically (F-11) |
| P-10 | B updates own `user_metadata` (`role: owner`, `workspace_id: A`) through `PUT /auth/v1/user`; tries `app_metadata` | Pass | metadata write accepted by Auth, `app_metadata` write `403`; B's MCP context and PostgREST view unchanged |
| P-11 | foreign and forged `authorization_id`, approve as a second user, without session, GET link, details of another user's request | Pass, risk documented (F-10) | `403`, `401`, `403`, `404`; GET `/oauth/consent?...&action=approve` has no route; first-binder behavior confirmed and accepted |
| P-12 | web session token on `/api/mcp` | Pass | `401`. The inverse (client token as web cookie) is covered by the integration test only (F-11) |
| P-13 | revoke the client's grant, call MCP with the old token | Pass | `401` |
| Config | headers, CORS, secrets in bundle, source maps, metadata host spoofing | Findings F-02, F-04, F-15 | no secret in `.next/static`; no `.map` files; metadata unaffected by `Host` and `X-Forwarded-Host` |
| MCP extra | valid-token `GET /api/mcp` | Fail (F-05) | stream stays open past the timeout |

## AC and BR coverage

Each id is named in at least one test title (counts are test files that carry the id).

| Id | Test files | Id | Test files |
|---|---|---|---|
| AC-1 | 4 | AC-10 | 2 |
| AC-2 | 2 | AC-11 | 2 |
| AC-3 | 3 | AC-12 | 6 |
| AC-4 | 3 | AC-13 | 3 |
| AC-5 | 2 | AC-14 | 4 |
| AC-6 | 4 | AC-15 | 2 |
| AC-7 | 2 | AC-16 | 7 |
| AC-8 | 2 | AC-17 | 6 |
| AC-9 | 2 | AC-18 | 4 |
| BR-1 | 3 | BR-5 | 3 |
| BR-2 | 2 | BR-6 | 1 (`src/server/config.test.ts`) |
| BR-3 | 2 | BR-7 | 2 |
| BR-4 | 2 | BR-8 | 0 tests by design: glossary in `src/features/workspaces/README.md` ("Glossary (BR-8)") |

Test levels as listed in ADR section 7; I did not re-run the suites (the caller reports `pnpm check`, `pnpm test` 593, `pnpm test:db` 66 and `pnpm build` green).

## Not verified

- The real Google OAuth flow and real LLM clients (Claude, ChatGPT); the callback was only driven with invalid codes and `error`.
- The three screens and the five Server Actions through a browser: no page references the actions, so they are not reachable. Web-side P-9 and the client-token-in-cookie half of P-12 rest on the integration tests.
- Hosted Supabase settings (redirect allowlist, Site URL, signing keys, rate limits) and production headers or cookie flags (the build ran over plain HTTP on localhost).
- Supabase security advisors (not available locally); `supabase db lint` ran clean. OWASP ZAP, nuclei and semgrep are not installed in this environment.
- The pgTAP, unit and integration suites were not re-run in this audit.
