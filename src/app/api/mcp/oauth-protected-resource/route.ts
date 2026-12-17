import { env } from "@/server/env"

/**
 * RFC 9728 protected resource metadata of the MCP endpoint. It is built from
 * configuration only, never from the request's host or forwarded headers.
 *
 * @param request - The incoming request (unused on purpose).
 * @returns The public JSON document.
 */
export function GET(request: Request): Response {
  void request
  const site = env.NEXT_PUBLIC_SITE_URL.replace(/\/$/, "")
  const supabase = env.NEXT_PUBLIC_SUPABASE_URL.replace(/\/$/, "")
  return Response.json({
    resource: `${site}/api/mcp`,
    authorization_servers: [`${supabase}/auth/v1`],
    bearer_methods_supported: ["header"],
  })
}
