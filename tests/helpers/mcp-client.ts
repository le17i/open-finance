import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js"

/** An MCP endpoint as a function: what a Route Handler or `createMcpHandler` is. */
export type McpEndpoint = (request: Request) => Promise<Response>

export const MCP_URL = "http://localhost:3000/api/mcp"

const JSON_RPC_HEADERS = {
  "content-type": "application/json",
  accept: "application/json, text/event-stream",
}

/** One raw JSON-RPC POST, for the cases where the SDK client would hide the HTTP answer (401). */
export function postJsonRpc(
  endpoint: McpEndpoint,
  token: string | undefined,
  body: Record<string, unknown>
): Promise<Response> {
  return endpoint(
    new Request(MCP_URL, {
      method: "POST",
      headers: {
        ...JSON_RPC_HEADERS,
        ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, ...body }),
    })
  )
}

/** A `tools/call` as raw HTTP. */
export function callToolRaw(
  endpoint: McpEndpoint,
  token: string | undefined,
  name: string,
  args: Record<string, unknown> = {}
): Promise<Response> {
  return postJsonRpc(endpoint, token, {
    method: "tools/call",
    params: { name, arguments: args },
  })
}

/** Connects the official SDK client to the endpoint in-process, with a bearer token. */
export async function connectMcp(
  endpoint: McpEndpoint,
  token: string
): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(MCP_URL), {
    fetch: (url, init) => endpoint(new Request(url, init)),
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  })
  const client = new Client({ name: "qa-client", version: "1.0.0" })
  await client.connect(transport)
  return client
}

/** What a tool call returned: the error code, or the parsed data. */
export type ToolOutcome =
  { ok: true; data: unknown } | { ok: false; code: string }

type ToolResult = {
  isError?: boolean
  content?: { type: string; text?: string }[]
}

/**
 * Reads a `tools/call` result the way the server must write it: one text
 * content holding JSON, `{ code, message }` when `isError` is true.
 */
export function outcomeOf(result: ToolResult): ToolOutcome {
  const text = result.content?.[0]?.text
  if (typeof text !== "string") throw new Error("tool result has no text")
  const parsed: unknown = JSON.parse(text)
  if (!result.isError) return { ok: true, data: parsed }
  const code = (parsed as { code?: unknown }).code
  if (typeof code !== "string") throw new Error("tool error has no code")
  return { ok: false, code }
}
