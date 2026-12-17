import { describe, expect, it } from "vitest"
import { createTranslator } from "./translate"

const dictionary = {
  common: {
    continue: "Continue",
    greeting: "Hello, {name}",
    step: "Step {current} of {total}",
  },
  errors: { generic: "Something went wrong" },
}

describe("createTranslator", () => {
  const t = createTranslator(dictionary)

  it("BR-15: returns the text of a nested key", () => {
    expect(t("common.continue")).toBe("Continue")
    expect(t("errors.generic")).toBe("Something went wrong")
  })

  it("BR-15: replaces {params} with their values", () => {
    expect(t("common.step", { current: 1, total: 3 })).toBe("Step 1 of 3")
    expect(t("common.greeting", { name: "Ana" })).toBe("Hello, Ana")
  })

  it("BR-15: leaves a placeholder without a value as it is", () => {
    expect(t("common.greeting")).toBe("Hello, {name}")
  })

  it("BR-15 / R-9: values are inserted as plain text, never as markup", () => {
    expect(t("common.greeting", { name: "<b>x</b>" })).toBe("Hello, <b>x</b>")
    // A value that looks like a placeholder is not expanded again.
    expect(t("common.step", { current: "{total}", total: 3 })).toBe(
      "Step {total} of 3"
    )
  })

  it("BR-15: returns the key for an unknown or non-text key instead of throwing", () => {
    const loose = t as (key: string) => string
    expect(loose("common.missing")).toBe("common.missing")
    expect(loose("common")).toBe("common")
    expect(loose("__proto__.x")).toBe("__proto__.x")
  })
})
