import { afterEach, describe, expect, it, vi } from "vitest"
import { createSupabaseBrowserClient } from "./browser"

afterEach(() => vi.unstubAllEnvs())

describe("createSupabaseBrowserClient", () => {
  it("R-6: builds a client from the public variables", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321")
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-value")
    const client = createSupabaseBrowserClient() as {
      auth: { getUser: unknown }
    }
    expect(typeof client.auth.getUser).toBe("function")
  })

  it.each(["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY"])(
    "R-6: a missing %s is rejected and named",
    (name) => {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://127.0.0.1:54321")
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", "anon-key-value")
      vi.stubEnv(name, "")
      expect(() => createSupabaseBrowserClient()).toThrow(name)
    }
  )
})
