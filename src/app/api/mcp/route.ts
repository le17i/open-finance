import {
  getCtx,
  permissionSchema,
  requirePermission,
  type Ctx,
} from "@/features/workspaces"
import { getSession } from "@/server/auth"
import { env } from "@/server/env"
import { createLogger, incrementCounter } from "@/server/observability"
import { tools } from "@/server/mcp/registry"
import { createMcpHandler } from "@/server/mcp/server"
import { err } from "@/lib/result"

const log = createLogger("mcp.route")
const BEARER = /^Bearer ([^\s]+)$/i

function buildHandler() {
  return createMcpHandler<Ctx, string>({
    tools,
    // Bearer token -> verified OAuth session -> workspace context (role read from the database).
    authenticate: async (request) => {
      const token = BEARER.exec(request.headers.get("authorization") ?? "")?.[1]
      if (!token) return err("unauthenticated", "Sign in to continue.")
      const session = await getSession({ bearerToken: token })
      if (!session.ok) return session
      const ctx = await getCtx(session.data)
      // The LLM shows this message to the user, so it says what to do next.
      if (!ctx.ok && ctx.error.code === "no_membership") {
        return err(
          "no_membership",
          "Finish setting up your workspace in the app."
        )
      }
      return ctx
    },
    // An unknown permission name on a tool is a bug; it never grants access.
    authorize: (ctx, permission) => {
      const known = permissionSchema.safeParse(permission)
      const allowed = known.success
        ? requirePermission(ctx.role, known.data)
        : err("forbidden", "Your role does not allow this action.")
      if (!allowed.ok) {
        log.warn({
          action: "auth.permission.denied",
          actor: { type: "user", id: ctx.userId },
          message: "A tool call was denied by the caller's role.",
          data: {
            role: ctx.role,
            permission,
            workspaceId: ctx.workspaceId,
            memberId: ctx.memberId,
            channel: "mcp",
          },
        })
        incrementCounter("auth_permission_denied_total", { channel: "mcp" })
      }
      return allowed
    },
    describeCaller: (ctx) => ({ userId: ctx.userId, clientId: ctx.clientId }),
    resourceMetadataUrl: `${env.NEXT_PUBLIC_SITE_URL}/api/mcp/oauth-protected-resource`,
    serverInfo: { name: "open-finance", version: "1.0.0" },
  })
}

// Built on first request: the environment is read at runtime, not at build time.
let handler: ReturnType<typeof buildHandler> | undefined
function handle(request: Request): Promise<Response> {
  handler ??= buildHandler()
  return handler(request)
}

/** Streamable HTTP endpoint of the MCP server: composes the guards of ADR-0001 (section 4.4). */
export const POST = handle

/** Not used by the stateless server; the transport answers. */
export const GET = handle

/** Not used by the stateless server; the transport answers. */
export const DELETE = handle
