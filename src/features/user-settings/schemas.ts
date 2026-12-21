import { z } from "zod"
import { localeSchema } from "@/lib/i18n"

/** The caller's settings (ADR-0003, section 4.2); both values are null until set (AC-40). */
export const userSettingsSchema = z.strictObject({
  preferredLocale: localeSchema.nullable(),
  onboardingCompleteAt: z.date().nullable(),
})

export type UserSettings = z.infer<typeof userSettingsSchema>
