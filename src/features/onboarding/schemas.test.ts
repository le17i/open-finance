/** Unit tests for the onboarding contracts (ADR-0001, section 4.2). */
import { describe, expect, it } from "vitest"
import { onboardingStepSchema } from "./schemas"

describe("onboardingStepSchema", () => {
  it.each(["workspace", "done"])("AC-6: accepts %j", (step) => {
    expect(onboardingStepSchema.safeParse(step).success).toBe(true)
  })

  it.each([
    ["an unknown step", "profile"],
    ["an empty string", ""],
    ["another case", "Done"],
    ["null", null],
    ["a number", 1],
  ])("AC-6: rejects %s", (_label, value) => {
    expect(onboardingStepSchema.safeParse(value).success).toBe(false)
  })
})
