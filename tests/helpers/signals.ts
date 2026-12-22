import { expect } from "vitest"
import { SUPPORTED_LOCALES } from "@/lib/i18n/locales"
import { SUPPORTED_CURRENCIES } from "@/lib/money/currencies"
import { type createFakeObservability } from "@/server/observability"

/** What the fake observability door captured during a test. */
export type FakeObservability = ReturnType<typeof createFakeObservability>

/**
 * ADR-0001 section 8 allowlist, as keys of `data` in a log line and attributes of a span.
 * `userId` is carried by `actor.id` (ADR-0002); it may also appear here. `decision`,
 * `permission` and `channel` are the extra names section 8.1 uses in its signal rows.
 */
export const ALLOWED_FIELDS = [
  "userId",
  "workspaceId",
  "memberId",
  "role",
  "code",
  "outcome",
  "hasWorkspace",
  "clientId",
  "durationMs",
  "tool",
  "decision",
  "permission",
  "channel",
  // ADR-0003 section 8: currency codes and the from/to of a change, never amounts or names.
  "currency",
  "from",
  "to",
] as const

/** Attributes of a metric data point: low cardinality, never an id. */
export const ALLOWED_METRIC_ATTRIBUTES = [
  "outcome",
  "has_workspace",
  "code",
  "channel",
  "decision",
  "tool",
  "currency",
] as const

/**
 * What `from` and `to` may hold (ADR-0003 section 8): a currency or locale code, or null for
 * "none before" (a first locale). Never an amount or a name.
 */
const CODES: readonly unknown[] = [
  ...SUPPORTED_CURRENCIES,
  ...SUPPORTED_LOCALES,
  null,
]

/** Log lines with one `action` (the event name), in call order. */
export function logsOf(fake: FakeObservability, action: string) {
  return fake.entries.filter((entry) => entry.action === action)
}

/** Everything captured, as one string, to search for data that must never be there. */
export function everythingCaptured(fake: FakeObservability): string {
  return JSON.stringify({
    entries: fake.entries,
    spans: fake.spans,
    counters: fake.counters,
    durations: fake.durations,
  })
}

/** Fails when a log, span or metric uses a key outside the allowlist or a redacted value. */
export function expectAllowlisted(fake: FakeObservability): void {
  const fields: readonly string[] = ALLOWED_FIELDS
  const metricKeys: readonly string[] = ALLOWED_METRIC_ATTRIBUTES
  for (const entry of fake.entries) {
    for (const key of Object.keys(entry.data ?? {})) {
      expect(fields, `${entry.action} data.${key}`).toContain(key)
    }
    expect(Object.values(entry.data ?? {})).not.toContain("[redacted]")
    // `from` and `to` are only ever codes (ADR-0003 section 8), never amounts or names.
    for (const key of ["from", "to"] as const) {
      const value = entry.data?.[key]
      if (value !== undefined) {
        expect(CODES, `${entry.action} data.${key}`).toContain(value)
      }
    }
  }
  for (const span of fake.spans) {
    for (const key of Object.keys(span.attributes)) {
      expect(fields, `${span.name} attribute ${key}`).toContain(key)
    }
    for (const key of ["from", "to"] as const) {
      const value = span.attributes[key]
      if (value !== undefined) {
        expect(CODES, `${span.name} attribute ${key}`).toContain(value)
      }
    }
  }
  for (const metric of [...fake.counters, ...fake.durations]) {
    for (const key of Object.keys(metric.attributes)) {
      expect(metricKeys, `${metric.name} attribute ${key}`).toContain(key)
    }
  }
}

/** Fails when any forbidden text (email, names, tokens, codes, URLs) appears anywhere captured. */
export function expectNoPersonalData(
  fake: FakeObservability,
  forbidden: readonly (string | undefined)[]
): void {
  const captured = everythingCaptured(fake)
  for (const text of forbidden) {
    if (text) expect(captured).not.toContain(text)
  }
}

/** Counter increments of one metric, as their attributes. */
export function countersOf(fake: FakeObservability, name: string) {
  return fake.counters.filter((c) => c.name === name).map((c) => c.attributes)
}
