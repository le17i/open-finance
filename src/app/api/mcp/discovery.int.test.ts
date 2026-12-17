/**
 * Integration tests for the OAuth protected resource metadata (RFC 9728,
 * ADR-0001, Phase 4, section 4.4), against the local Supabase stack.
 *
 * Contract backend must follow:
 * - `src/app/api/mcp/oauth-protected-resource/route.ts` exports `GET`
 *   (`(request: Request) => Response`), a public, unauthenticated JSON document
 *   `{ resource, authorization_servers, bearer_methods_supported }` and nothing
 *   else: `resource` is `${NEXT_PUBLIC_SITE_URL}/api/mcp`, the only authorization
 *   server is the project's Auth issuer `${NEXT_PUBLIC_SUPABASE_URL}/auth/v1`,
 *   bearer tokens only in the header. It never reads the request's host, so a
 *   forged `Host` or `X-Forwarded-Host` cannot change it.
 * - The same document is reachable at the RFC 9728 well-known paths through
 *   rewrites in `next.config.ts` (see `discovery.test.ts`).
 */
import { describe, expect, it } from "vitest"
import { MCP_URL } from "@tests/helpers/mcp-client"
import { stack } from "@tests/helpers/supabase-env"
import { GET } from "./oauth-protected-resource/route"

const ISSUER = () => `${stack().apiUrl}/auth/v1`

async function metadata(init: RequestInit = {}) {
  const response = GET(new Request(`${MCP_URL}/oauth-protected-resource`, init))
  return { response, body: await response.clone().json() }
}

describe("GET /api/mcp/oauth-protected-resource", () => {
  it("AC-17: returns JSON naming this resource, the project's Auth issuer and header bearer tokens", async () => {
    const { response, body } = await metadata()
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toMatch(/application\/json/)
    expect(body).toEqual({
      resource: MCP_URL,
      authorization_servers: [ISSUER()],
      bearer_methods_supported: ["header"],
    })
  })

  it("AC-17: is public: a request with no credentials gets the document", async () => {
    const { response } = await metadata({ headers: {} })
    expect(response.status).toBe(200)
  })

  it("AC-17: the document does not change with a forged Host or forwarded headers", async () => {
    const { body } = await metadata({
      headers: {
        host: "evil.example",
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "http",
      },
    })
    expect(body.resource).toBe(MCP_URL)
    expect(body.authorization_servers).toEqual([ISSUER()])
  })

  it("AC-17: the named authorization server is the real Auth server and serves its own metadata", async () => {
    const { body } = await metadata()
    const [server] = body.authorization_servers as string[]
    const res = await fetch(`${server}/.well-known/oauth-authorization-server`)
    expect(res.status).toBe(200)
    const doc = (await res.json()) as {
      issuer: string
      registration_endpoint?: string
      code_challenge_methods_supported?: string[]
    }
    expect(doc.issuer).toBe(server)
    expect(doc.registration_endpoint).toBeTruthy()
    expect(doc.code_challenge_methods_supported).toContain("S256")
  })
})
