import { describe, expect, it } from "vitest"
import { permissionSchema, roleSchema } from "./schemas"
import {
  can,
  defaultWorkspaceName,
  requirePermission,
  type Permission,
  type Role,
} from "./rules"

const roles: Role[] = ["owner", "admin", "viewer"]

// The table in ADR-0001 section 4.3 (BR-4), written out independently of rules.ts.
const expected: Record<Role, Permission[]> = {
  owner: [
    "workspace:read",
    "members:read",
    "family_data:read",
    "own_data:write",
    "family_data:write",
    "members:manage",
    "workspace:manage",
    "owners:grant",
    "billing:manage",
    "workspace:delete",
  ],
  admin: [
    "workspace:read",
    "members:read",
    "family_data:read",
    "own_data:write",
    "family_data:write",
    "members:manage",
  ],
  viewer: [
    "workspace:read",
    "members:read",
    "family_data:read",
    "own_data:write",
  ],
}

const allPermissions = expected.owner

describe("permissions", () => {
  it("BR-4: the permission list is the ten names of the ADR table", () => {
    expect([...permissionSchema.options].sort()).toEqual(
      [...allPermissions].sort()
    )
    expect([...roleSchema.options].sort()).toEqual([...roles].sort())
  })

  it("BR-1: owner has every permission", () => {
    for (const permission of allPermissions) {
      expect(can("owner", permission), permission).toBe(true)
      expect(requirePermission("owner", permission).ok, permission).toBe(true)
    }
  })

  it("BR-4: permission map equals the table in the ADR for owner, admin and viewer", () => {
    for (const role of roles) {
      const granted = allPermissions.filter((p) => can(role, p))
      expect(granted.sort(), role).toEqual([...expected[role]].sort())
    }
  })

  it("BR-4: requirePermission agrees with can for every role and permission", () => {
    for (const role of roles) {
      for (const permission of allPermissions) {
        expect(
          requirePermission(role, permission).ok,
          `${role} ${permission}`
        ).toBe(can(role, permission))
      }
    }
  })

  it("AC-13: requirePermission returns forbidden for a role without the permission", () => {
    for (const role of roles) {
      for (const permission of allPermissions) {
        if (expected[role].includes(permission)) continue
        const result = requirePermission(role, permission)
        expect(result.ok, `${role} ${permission}`).toBe(false)
        if (!result.ok) {
          expect(result.error.code, `${role} ${permission}`).toBe("forbidden")
          expect(typeof result.error.message).toBe("string")
        }
      }
    }
  })

  it("AC-13: viewer cannot write family data and admin cannot manage the workspace", () => {
    const viewer = requirePermission("viewer", "family_data:write")
    const admin = requirePermission("admin", "workspace:manage")
    expect(viewer).toMatchObject({ ok: false, error: { code: "forbidden" } })
    expect(admin).toMatchObject({ ok: false, error: { code: "forbidden" } })
  })

  it("BR-7: permissions are derived from a role value only, never from metadata", () => {
    // Both functions take (role, permission): a role string, not a user or metadata object.
    expect(can.length).toBe(2)
    expect(requirePermission.length).toBe(2)
    // Anything that is not a known role value grants nothing.
    const forged = { role: "owner", user_metadata: { role: "owner" } }
    expect(can(forged as never, "workspace:delete")).toBe(false)
    expect(can("superuser" as never, "workspace:read")).toBe(false)
    expect(can(undefined as never, "workspace:read")).toBe(false)
    expect(requirePermission(forged as never, "workspace:read")).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    })
  })
})

describe("defaultWorkspaceName", () => {
  it("AC-2: derives the name from the display name", () => {
    expect(defaultWorkspaceName("Ana")).toBe("Ana's workspace")
  })

  it('AC-2: falls back to "My workspace" without a usable display name', () => {
    expect(defaultWorkspaceName()).toBe("My workspace")
    expect(defaultWorkspaceName(undefined)).toBe("My workspace")
    expect(defaultWorkspaceName("")).toBe("My workspace")
    expect(defaultWorkspaceName("   ")).toBe("My workspace")
  })

  it("AC-2: trims the display name before building the name", () => {
    expect(defaultWorkspaceName("  Ana  ")).toBe("Ana's workspace")
  })

  it("AC-2: the result is trimmed to 80 characters", () => {
    const name = defaultWorkspaceName("x".repeat(200))
    expect(name.length).toBeLessThanOrEqual(80)
    expect(name.length).toBe(80)
    expect(name).toBe(name.trim())
  })

  it("AC-2: a name that fits in 80 characters is kept whole", () => {
    const displayName = "y".repeat(80 - "'s workspace".length)
    expect(defaultWorkspaceName(displayName)).toBe(`${displayName}'s workspace`)
  })
})
