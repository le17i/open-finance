import { describe, expect, it } from "vitest"
import { permissionSchema, roleSchema } from "./schemas"
import {
  can,
  defaultWorkspaceName,
  requirePermission,
  type Permission,
  type Role,
} from "./rules"

// The business rules live in rules.ts (BR-4). These scenarios pin the ones the
// spec calls out, instead of keeping a second copy of the whole permission map.
const scenarios: { role: Role; permission: Permission; allowed: boolean }[] = [
  // BR-1: the owner can do everything.
  ...permissionSchema.options.map((permission) => ({
    role: "owner" as const,
    permission,
    allowed: true,
  })),
  // Admin manages members and family data, but not the workspace itself.
  { role: "admin", permission: "members:manage", allowed: true },
  { role: "admin", permission: "family_data:write", allowed: true },
  { role: "admin", permission: "workspace:manage", allowed: false },
  { role: "admin", permission: "workspace:delete", allowed: false },
  { role: "admin", permission: "owners:grant", allowed: false },
  { role: "admin", permission: "billing:manage", allowed: false },
  // Viewer reads, and writes only their own data.
  { role: "viewer", permission: "workspace:read", allowed: true },
  { role: "viewer", permission: "family_data:read", allowed: true },
  { role: "viewer", permission: "own_data:write", allowed: true },
  { role: "viewer", permission: "family_data:write", allowed: false },
  { role: "viewer", permission: "members:manage", allowed: false },
  { role: "viewer", permission: "workspace:manage", allowed: false },
  // ADR-0003 BR-5: owner and admin change the workspace settings, viewers do not.
  { role: "admin", permission: "workspace:settings", allowed: true },
  { role: "viewer", permission: "workspace:settings", allowed: false },
]

const label = ({ role, permission, allowed }: (typeof scenarios)[number]) =>
  `${role} ${allowed ? "has" : "lacks"} ${permission}`

describe("permissions", () => {
  it("BR-4: roles and permissions are the values the spec names", () => {
    expect([...roleSchema.options].sort()).toEqual(["admin", "owner", "viewer"])
    expect(permissionSchema.options).toHaveLength(11)
  })

  it("BR-5: workspace:settings is granted to owner and admin, not viewer", () => {
    expect(can("owner", "workspace:settings")).toBe(true)
    expect(can("admin", "workspace:settings")).toBe(true)
    expect(can("viewer", "workspace:settings")).toBe(false)
    expect(requirePermission("viewer", "workspace:settings")).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    })
  })

  it.each(scenarios)(
    "BR-4: can() says $role / $permission is $allowed",
    (s) => {
      expect(can(s.role, s.permission), label(s)).toBe(s.allowed)
    }
  )

  it.each(scenarios)(
    "AC-13: requirePermission agrees with can() for $role / $permission",
    (s) => {
      const result = requirePermission(s.role, s.permission)
      expect(result.ok, label(s)).toBe(s.allowed)
      if (!result.ok) {
        expect(result.error.code).toBe("forbidden")
        expect(typeof result.error.message).toBe("string")
      }
    }
  )

  it("BR-4: each role holds a subset of the permissions of the role above it", () => {
    const held = (role: Role) =>
      permissionSchema.options.filter((p) => can(role, p))
    expect(held("admin")).toEqual(expect.arrayContaining(held("viewer")))
    expect(held("owner")).toEqual(expect.arrayContaining(held("admin")))
    expect(held("owner")).toHaveLength(permissionSchema.options.length)
  })

  it("BR-7: permissions are derived from a role value only, never from metadata", () => {
    // Both functions take (role, permission): a role string, not a user or metadata object.
    expect(can.length).toBe(2)
    expect(requirePermission.length).toBe(2)
  })

  it.each([
    {
      name: "user metadata object",
      role: { role: "owner", user_metadata: { role: "owner" } },
    },
    { name: "unknown role string", role: "superuser" },
    { name: "undefined", role: undefined },
    { name: "inherited property name", role: "constructor" },
  ])("BR-7: a forged role ($name) grants nothing", ({ role }) => {
    expect(can(role as never, "workspace:read")).toBe(false)
    expect(requirePermission(role as never, "workspace:read")).toMatchObject({
      ok: false,
      error: { code: "forbidden" },
    })
  })
})

describe("defaultWorkspaceName", () => {
  it.each([
    { displayName: "Ana", expected: "Ana's workspace" },
    { displayName: "  Ana  ", expected: "Ana's workspace" },
    { displayName: undefined, expected: "My workspace" },
    { displayName: "", expected: "My workspace" },
    { displayName: "   ", expected: "My workspace" },
  ])(
    'AC-2: defaultWorkspaceName($displayName) is "$expected"',
    ({ displayName, expected }) => {
      expect(defaultWorkspaceName(displayName)).toBe(expected)
    }
  )

  it("AC-2: the result is trimmed to 80 characters", () => {
    const name = defaultWorkspaceName("x".repeat(200))
    expect(name).toHaveLength(80)
    expect(name).toBe(name.trim())
  })

  it("AC-2: a name that fits in 80 characters is kept whole", () => {
    const displayName = "y".repeat(80 - "'s workspace".length)
    expect(defaultWorkspaceName(displayName)).toBe(`${displayName}'s workspace`)
  })
})
