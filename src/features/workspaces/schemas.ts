import { z } from "zod"

/** Roles a member can hold in a workspace. */
export const roleSchema = z.enum(["owner", "admin", "viewer"])

/** Permission names checked by `can` and `requirePermission`. */
export const permissionSchema = z.enum([
  // Grouped by context, then alphabetical.
  "billing:manage",
  "family_data:read",
  "family_data:write",
  "members:manage",
  "members:read",
  "own_data:write",
  "owners:grant",
  "workspace:delete",
  "workspace:manage",
  "workspace:read",
])

/** Input to create a workspace. The user and the workspace id are never inputs. */
export const createWorkspaceSchema = z
  .object({ name: z.string().trim().min(1).max(80) })
  .strict()

/** The caller's workspace context, as returned by the MCP tool. */
export const workspaceContextSchema = z.object({
  workspaceId: z.uuid(),
  workspaceName: z.string(),
  memberId: z.uuid(),
  role: roleSchema,
  permissions: z.array(permissionSchema),
})

export type Role = z.infer<typeof roleSchema>
export type Permission = z.infer<typeof permissionSchema>
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>
export type WorkspaceContext = z.infer<typeof workspaceContextSchema>

/** A user's membership in a workspace, as read for building `Ctx`. */
export type Membership = {
  id: string
  workspaceId: string
  role: Role
}

/** What creating a workspace returns: its id and whether this call made it. */
export type CreatedWorkspace = { workspaceId: string; created: boolean }
