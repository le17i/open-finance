import { describe, expect, it, vi } from "vitest"
import { toSupabaseCookies, type CookieStore } from "./server"

type Adapter = {
  getAll(): { name: string; value: string }[]
  setAll(
    cookies: {
      name: string
      value: string
      options?: Record<string, unknown>
    }[]
  ): void
}

function store(overrides: Partial<CookieStore> = {}): CookieStore {
  return {
    getAll: () => [{ name: "sb-auth", value: "v" }],
    set: vi.fn(),
    ...overrides,
  }
}

describe("toSupabaseCookies", () => {
  it("R-6: reads every cookie of the request", () => {
    const adapter = toSupabaseCookies(store()) as Adapter
    expect(adapter.getAll()).toEqual([{ name: "sb-auth", value: "v" }])
  })

  it("R-6: writes refreshed cookies with their options", () => {
    const s = store()
    const adapter = toSupabaseCookies(s) as Adapter
    adapter.setAll([{ name: "sb-auth", value: "new", options: { path: "/" } }])
    expect(s.set).toHaveBeenCalledWith("sb-auth", "new", { path: "/" })
  })

  it("R-6: a store that cannot write (Server Component) does not throw", () => {
    const s = store({
      set: () => {
        throw new Error("Cookies can only be modified in a Server Action")
      },
    })
    const adapter = toSupabaseCookies(s) as Adapter
    expect(() =>
      adapter.setAll([{ name: "sb-auth", value: "new" }])
    ).not.toThrow()
  })
})
