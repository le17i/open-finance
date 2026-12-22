import { pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core"
import type { Locale } from "@/lib/i18n"

/** One settings row per user: preferred locale and onboarding completion (ADR-0003, section 4.1). */
export const userSettings = pgTable("user_settings", {
  // References auth.users(id) on delete cascade, which Drizzle does not model; the database enforces it.
  userId: uuid("user_id").primaryKey(),
  // Domain public.locale_code over text; null until the user chooses (AC-40).
  preferredLocale: text("preferred_locale").$type<Locale>(),
  // Set only by public.mark_onboarding_complete(); the first completion wins.
  onboardingCompleteAt: timestamp("onboarding_complete_at", {
    withTimezone: true,
  }),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
})
