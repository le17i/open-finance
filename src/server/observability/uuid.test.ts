import { describe, expect, it } from "vitest"
import { uuidv7 } from "./uuid"

describe("uuidv7", () => {
  it("R-7: returns a version 7 UUID", () => {
    expect(uuidv7()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    )
  })

  it("R-7: ids are unique", () => {
    const ids = new Set(Array.from({ length: 1000 }, () => uuidv7(1)))
    expect(ids.size).toBe(1000)
  })

  it("R-7: ids sort by time", () => {
    expect(uuidv7(1_000) < uuidv7(2_000)).toBe(true)
  })

  it("R-7: encodes the timestamp in the first 48 bits", () => {
    const ms = 1_765_411_200_000
    const id = uuidv7(ms).replace("-", "")
    expect(parseInt(id.slice(0, 12), 16)).toBe(ms)
  })
})
