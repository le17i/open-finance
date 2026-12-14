import { z } from "zod"

// Stub: the real schema is `z.enum(["workspace", "done"])`.
/** Where a signed-in user goes next: the workspace step or the app. */
export const onboardingStepSchema = z.never()

/** The output of `getNextStep`. */
export type OnboardingStep = z.infer<typeof onboardingStepSchema>
