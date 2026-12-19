import { describe, expect, it } from "vitest"
import { SUPPORTED_CURRENCIES } from "@/lib/money"
import {
  createWorkspaceSchema,
  permissionSchema,
  roleSchema,
  workspaceContextSchema,
  updateDefaultCurrencySchema,
  workspaceSettingsSchema,
} from "./schemas"

describe("createWorkspaceSchema", () => {
  it("AC-1: accepts a valid name", () => {
    expect(createWorkspaceSchema.parse({ name: "Family" })).toEqual({
      name: "Family",
    })
  })

  it("AC-1: trims the name", () => {
    expect(createWorkspaceSchema.parse({ name: "  Family  " }).name).toBe(
      "Family"
    )
  })

  it("AC-1: accepts 1 and 80 characters", () => {
    expect(createWorkspaceSchema.safeParse({ name: "a" }).success).toBe(true)
    expect(
      createWorkspaceSchema.safeParse({ name: "a".repeat(80) }).success
    ).toBe(true)
  })

  it("AC-1: rejects empty and blank names", () => {
    expect(createWorkspaceSchema.safeParse({ name: "" }).success).toBe(false)
    expect(createWorkspaceSchema.safeParse({ name: "   " }).success).toBe(false)
  })

  it("AC-1: rejects names over 80 characters, also after trimming", () => {
    expect(
      createWorkspaceSchema.safeParse({ name: "a".repeat(81) }).success
    ).toBe(false)
    expect(
      createWorkspaceSchema.safeParse({ name: ` ${"a".repeat(81)} ` }).success
    ).toBe(false)
  })

  it("AC-1: rejects non-string names and a missing name", () => {
    for (const name of [1, null, undefined, true, {}, ["a"]]) {
      expect(createWorkspaceSchema.safeParse({ name }).success).toBe(false)
    }
    expect(createWorkspaceSchema.safeParse({}).success).toBe(false)
  })

  it("AC-10: rejects extra keys such as workspaceId, role and userId", () => {
    for (const extra of [
      { workspaceId: "00000000-0000-0000-0000-000000000001" },
      { role: "owner" },
      { userId: "u1" },
    ]) {
      expect(
        createWorkspaceSchema.safeParse({ name: "Family", ...extra }).success
      ).toBe(false)
    }
  })
})

describe("createWorkspaceSchema currency (ADR-0003)", () => {
  it("AC-2: the currency is optional", () => {
    expect(createWorkspaceSchema.parse({ name: "Family" })).toEqual({
      name: "Family",
    })
  })

  it("AC-1: accepts every supported currency", () => {
    for (const currency of SUPPORTED_CURRENCIES) {
      expect(
        createWorkspaceSchema.parse({ name: "Family", currency }),
        currency
      ).toEqual({ name: "Family", currency })
    }
  })

  it.each([["XYZ"], ["usd"], [""], [" USD"], [null], [840]])(
    "AC-3: rejects the currency %j",
    (currency) => {
      expect(
        createWorkspaceSchema.safeParse({ name: "Family", currency }).success
      ).toBe(false)
    }
  )
})

describe("workspaceSettingsSchema", () => {
  it("AC-10: is the default currency only", () => {
    expect(workspaceSettingsSchema.parse({ defaultCurrency: "USD" })).toEqual({
      defaultCurrency: "USD",
    })
    expect(
      workspaceSettingsSchema.safeParse({ defaultCurrency: "usd" }).success
    ).toBe(false)
    expect(workspaceSettingsSchema.safeParse({}).success).toBe(false)
    expect(
      workspaceSettingsSchema.safeParse({
        defaultCurrency: "USD",
        workspaceId: "workspace-id",
      }).success
    ).toBe(false)
  })
})

describe("updateDefaultCurrencySchema", () => {
  it("AC-5: accepts every supported currency", () => {
    for (const currency of SUPPORTED_CURRENCIES) {
      expect(updateDefaultCurrencySchema.parse({ currency })).toEqual({
        currency,
      })
    }
  })

  it.each([
    ["an unsupported code", "XYZ"],
    ["a lower-case code", "usd"],
    ["an empty code", ""],
    ["a 10 KB string", "x".repeat(10_000)],
    ["SQL text", "'; drop table workspaces; --"],
    ["null", null],
    ["a missing value", undefined],
  ])("AC-8: rejects %s", (_label, currency) => {
    expect(updateDefaultCurrencySchema.safeParse({ currency }).success).toBe(
      false
    )
  })

  it.each([
    [{ workspaceId: "5b1c1d3e-6d2f-4b8e-9f27-0c1a2b3c4d5e" }],
    [{ role: "owner" }],
    [{ userId: "u1" }],
    [{ memberId: "m1" }],
  ])("AC-12: rejects the extra key %j", (extra) => {
    expect(
      updateDefaultCurrencySchema.safeParse({ currency: "USD", ...extra })
        .success
    ).toBe(false)
  })
})

describe("roleSchema and permissionSchema", () => {
  it("BR-4: roleSchema accepts owner, admin and viewer only", () => {
    for (const role of ["owner", "admin", "viewer"]) {
      expect(roleSchema.safeParse(role).success).toBe(true)
    }
    for (const role of ["member", "OWNER", "", null, 1]) {
      expect(roleSchema.safeParse(role).success).toBe(false)
    }
  })

  it("BR-4: permissionSchema accepts the eleven permission names only", () => {
    for (const p of [
      "workspace:settings",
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
    ]) {
      expect(permissionSchema.safeParse(p).success, p).toBe(true)
    }
    for (const p of ["workspace:write", "admin", "", null, "own_data:read"]) {
      expect(permissionSchema.safeParse(p).success).toBe(false)
    }
  })
})

describe("workspaceContextSchema", () => {
  const valid = {
    workspaceId: "5b1c1d3e-6d2f-4b8e-9f27-0c1a2b3c4d5e",
    workspaceName: "Family",
    memberId: "7a9d2c4f-1b3e-4c5d-8e6f-9a0b1c2d3e4f",
    role: "viewer",
    permissions: ["workspace:read", "members:read"],
  }

  it("AC-16: accepts a valid context", () => {
    expect(workspaceContextSchema.parse(valid)).toEqual(valid)
  })

  it("AC-16: rejects an unknown role or permission", () => {
    expect(
      workspaceContextSchema.safeParse({ ...valid, role: "root" }).success
    ).toBe(false)
    expect(
      workspaceContextSchema.safeParse({ ...valid, permissions: ["nope"] })
        .success
    ).toBe(false)
  })

  it("AC-16: rejects a missing field and a non-uuid id", () => {
    const { memberId: _omit, ...withoutMember } = valid
    expect(workspaceContextSchema.safeParse(withoutMember).success).toBe(false)
    expect(
      workspaceContextSchema.safeParse({ ...valid, workspaceId: "abc" }).success
    ).toBe(false)
  })
})
