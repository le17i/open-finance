import { z } from "zod"
import { localeSchema } from "@/lib/i18n"

/** The caller's settings (ADR-0003, section 4.2); both values are null until set (AC-40). */
export const userSettingsSchema = z.strictObject({
  preferredLocale: localeSchema.nullable(),
  onboardingCompleteAt: z.date().nullable(),
})

/** Input to change the locale. Strict: the user is never an input (AC-32, S-5). */
export const updateLocaleSchema = z.strictObject({ locale: localeSchema })

/** What onboarding saves at finish. Strict, like every input. */
export const onboardingResultSchema = z.strictObject({ locale: localeSchema })

export type UserSettings = z.infer<typeof userSettingsSchema>
export type UpdateLocaleInput = z.infer<typeof updateLocaleSchema>
export type OnboardingResult = z.infer<typeof onboardingResultSchema>
