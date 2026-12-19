import { err, ok, type Result } from "@/lib/result"
import type { Permission, Role } from "./schemas"

export type { Permission, Role } from "./schemas"

const MAX_NAME_LENGTH = 80

const READ_AND_OWN: readonly Permission[] = [
  "workspace:read",
  "members:read",
  "family_data:read",
  "own_data:write",
]

const ADMIN: readonly Permission[] = [
  ...READ_AND_OWN,
  "family_data:write",
  "members:manage",
  // ADR-0003 BR-5: owner and admin change the workspace settings (default currency).
  "workspace:settings",
]

// Single source of truth for BR-4 (ADR-0001, section 4.3).
const PERMISSIONS: Record<Role, ReadonlySet<Permission>> = {
  owner: new Set<Permission>([
    ...ADMIN,
    "workspace:manage",
    "owners:grant",
    "billing:manage",
    "workspace:delete",
  ]),
  admin: new Set<Permission>(ADMIN),
  viewer: new Set<Permission>(READ_AND_OWN),
}

/**
 * Tells whether a role holds a permission.
 *
 * @param role - The member's role value (never user metadata).
 * @param permission - The permission to check.
 * @returns True only for a known role that holds the permission.
 */
export function can(role: Role, permission: Permission): boolean {
  // Own-property lookup so forged values like "constructor" grant nothing.
  if (typeof role !== "string" || !Object.hasOwn(PERMISSIONS, role)) {
    return false
  }
  return PERMISSIONS[role].has(permission)
}

/**
 * Checks a permission and returns a typed outcome instead of throwing.
 *
 * @param role - The member's role value.
 * @param permission - The permission required.
 * @returns `ok` when allowed, otherwise a `forbidden` error.
 */
export function requirePermission(
  role: Role,
  permission: Permission
): Result<null> {
  if (can(role, permission)) return ok(null)
  return err("forbidden", "Your role does not allow this action.")
}

/**
 * Builds the default workspace name shown on onboarding.
 *
 * @param displayName - The user's display name, if known.
 * @returns "<name>'s workspace" or "My workspace", at most 80 characters.
 */
export function defaultWorkspaceName(displayName?: string): string {
  const name = displayName?.trim()
  if (!name) return "My workspace"
  return `${name}'s workspace`.slice(0, MAX_NAME_LENGTH).trim()
}
