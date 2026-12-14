import { z } from "zod"

/** Where a signed-in user goes next: the workspace step or the app. */
export const onboardingStepSchema = z.enum(["workspace", "done"])

/** The output of `getNextStep`. */
export type OnboardingStep = z.infer<typeof onboardingStepSchema>
