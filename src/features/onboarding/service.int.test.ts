/**
 * Integration tests for `getNextStep` (ADR-0001, Phase 3, section 4.3), against
 * the local Supabase stack with real users and RLS.
 *
 * Contract backend must follow:
 * - `getNextStep(session: Session): Promise<OnboardingStep>` in
 *   `src/features/onboarding/service.ts`. `Session` is the `workspaces` type
 *   (what `getSession` returns). It never returns a `Result` and never throws
 *   for a valid session.
 * - `"workspace"` while `workspaces.getMembership(session)` is `null`,
 *   otherwise `"done"`. It is read-only: it never creates a workspace.
 */
import { afterAll, describe, expect, it } from "vitest"
import { adminSql, closeAll } from "@tests/helpers/sql"
import { createTestUser, type TestUser } from "@tests/helpers/users"
import { createWorkspace, type Session } from "@/features/workspaces"
import { withUserDb } from "@/server/db/with-user-db"
import { onboardingStepSchema } from "./schemas"
import { getNextStep } from "./service"

afterAll(closeAll)

function sessionFor(user: TestUser): Session {
  return {
    userId: user.id,
    db: (fn) => withUserDb({ sub: user.id, role: "authenticated" }, fn),
  }
}

async function countWorkspaces(): Promise<number> {
  const [row] = await adminSql<{ n: number }[]>`
    select count(*)::int as n from public.workspaces`
  return row.n
}

describe("getNextStep", () => {
  it('AC-6: getNextStep returns "workspace" without a membership and "done" with one', async () => {
    const user = await createTestUser()
    const session = sessionFor(user)

    expect(await getNextStep(session)).toBe("workspace")

    const created = await createWorkspace(session, { name: "Home" })
    expect(created.ok).toBe(true)
    expect(await getNextStep(session)).toBe("done")
  })

  it("AC-6: the answer is a valid onboarding step", async () => {
    const user = await createTestUser()
    const step = await getNextStep(sessionFor(user))
    expect(onboardingStepSchema.safeParse(step).success).toBe(true)
  })

  it("AC-6: asking for the next step creates nothing, however many times", async () => {
    const user = await createTestUser()
    const before = await countWorkspaces()
    await getNextStep(sessionFor(user))
    await getNextStep(sessionFor(user))
    expect(await countWorkspaces()).toBe(before)
    const [members] = await adminSql<{ n: number }[]>`
      select count(*)::int as n from public.workspace_members
      where user_id = ${user.id}`
    expect(members.n).toBe(0)
  })

  it('AC-6: another user\'s workspace does not make a user "done"', async () => {
    const owner = await createTestUser()
    const other = await createTestUser()
    await createWorkspace(sessionFor(owner), { name: "Not yours" })
    expect(await getNextStep(sessionFor(other))).toBe("workspace")
  })

  it('AC-6: a membership with any role is "done"', async () => {
    const owner = await createTestUser()
    const viewer = await createTestUser()
    const created = await createWorkspace(sessionFor(owner), { name: "Team" })
    if (!created.ok) throw new Error("setup failed")
    await adminSql`
      insert into public.workspace_members (workspace_id, user_id, role)
      values (${created.data.workspaceId}, ${viewer.id}, 'viewer')`
    expect(await getNextStep(sessionFor(viewer))).toBe("done")
  })
})
