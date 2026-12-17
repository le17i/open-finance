import { beforeEach, describe, expect, it, vi } from "vitest"

const request = vi.hoisted(() => ({
  cookies: new Map<string, string>(),
  headers: new Map<string, string>(),
}))

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => {
      const value = request.cookies.get(name)
      return value === undefined ? undefined : { name, value }
    },
  }),
  headers: async () => ({
    get: (name: string) => request.headers.get(name.toLowerCase()) ?? null,
  }),
}))

const { LOCALE_COOKIE, getDictionary, getRequestLocale } =
  await import("./index")

describe("getRequestLocale", () => {
  beforeEach(() => {
    request.cookies.clear()
    request.headers.clear()
  })

  it("BR-12: uses the of_locale cookie name", () => {
    expect(LOCALE_COOKIE).toBe("of_locale")
  })

  it("BR-12: the saved locale passed by the route wins", async () => {
    request.cookies.set("of_locale", "en-US")
    request.headers.set("accept-language", "en-US")
    await expect(getRequestLocale("pt-BR")).resolves.toBe("pt-BR")
  })

  it("BR-12: then the of_locale cookie", async () => {
    request.cookies.set("of_locale", "pt-BR")
    request.headers.set("accept-language", "en-US")
    await expect(getRequestLocale(null)).resolves.toBe("pt-BR")
  })

  it("AC-26: then Accept-Language", async () => {
    request.headers.set("accept-language", "pt-PT,pt;q=0.9")
    await expect(getRequestLocale()).resolves.toBe("pt-BR")
  })

  it("AC-27 / T-16: invalid cookie and missing header fall back to en-US", async () => {
    request.cookies.set("of_locale", "fr-FR")
    await expect(getRequestLocale()).resolves.toBe("en-US")
  })
})

describe("getDictionary", () => {
  it("BR-15: loads the dictionary of each supported locale", async () => {
    const en = await getDictionary("en-US")
    const pt = await getDictionary("pt-BR")
    expect(en.common.actions.continue).toBe("Continue")
    expect(pt.common.actions.continue).toBe("Continuar")
  })
})
