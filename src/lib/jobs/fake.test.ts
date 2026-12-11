import { describe, expect, it } from "vitest"
import { createFakeJobsClient } from "./fake"

describe("createFakeJobsClient", () => {
  it("R-11: records events in order", async () => {
    const { client, sent } = createFakeJobsClient()
    await client.send({ name: "a/b.c", data: 1 })
    await client.send({ name: "a/b.d", data: 2 })
    expect(sent.map((e) => e.name)).toEqual(["a/b.c", "a/b.d"])
  })
})
