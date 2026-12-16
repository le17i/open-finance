import "server-only"
import { ok, type Result } from "@/lib/result"
import { getWorkspaceContext, type Ctx } from "../service"
import type { WorkspaceContext } from "../schemas"

/**
 * Handler of `workspaces_get_context`: describes the caller's own workspace and role.
 * The tool takes no input, so nothing but `ctx` decides what is returned (P-3).
 *
 * @param ctx - The caller's context, built from the token by the MCP route.
 * @returns The workspace context: ids, workspace name, role and permissions.
 */
export async function getContextHandler(
  ctx: Ctx
): Promise<Result<WorkspaceContext>> {
  return ok(await getWorkspaceContext(ctx))
}
