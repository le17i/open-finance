import { describe, expect, it } from "vitest"
import { createFakeEmailClient } from "./fake"

describe("createFakeEmailClient", () => {
  it("R-11: records messages in order", async () => {
    const { client, sent } = createFakeEmailClient()
    const base = { from: "a@x.co", to: ["b@x.co"], html: "<p>1</p>" }
    await client.send({ ...base, subject: "one" })
    await client.send({ ...base, subject: "two" })
    expect(sent.map((m) => m.subject)).toEqual(["one", "two"])
  })
})
