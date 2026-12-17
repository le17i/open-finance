import { z } from "zod"
import { describe, expect, it } from "vitest"
import { createFakeLoggerFactory } from "@/server/observability"
import { createFakeJobsClient } from "./fake"
import { createJobsLayer } from "./layer"

function setup(failWith?: Error) {
  const { client, sent } = createFakeJobsClient()
  const logs = createFakeLoggerFactory()
  const layer = createJobsLayer({
    client: failWith
      ? {
          send: async () => {
            throw failWith
          },
        }
      : client,
    createLogger: logs.createLogger,
  })
  layer.registerEvents({
    "transactions/transaction.created": z.object({
      workspaceId: z.string().min(1),
      transactionId: z.string().min(1),
    }),
  })
  return { layer, sent, logs }
}

const event = {
  name: "transactions/transaction.created",
  data: { workspaceId: "w1", transactionId: "t1" },
}

describe("sendEvent", () => {
  it("R-5: sends a valid event once", async () => {
    const { layer, sent } = setup()
    expect(await layer.sendEvent(event)).toEqual({
      ok: true,
      data: { sent: true },
    })
    expect(sent).toEqual([event])
  })

  it("R-5: an unknown event name is rejected before sending", async () => {
    const { layer, sent } = setup()
    expect(await layer.sendEvent({ ...event, name: "x/y.z" })).toMatchObject({
      ok: false,
      error: { code: "job_unknown_event" },
    })
    expect(sent).toHaveLength(0)
  })

  it("R-5: a payload without workspaceId is rejected before sending", async () => {
    const { layer, sent } = setup()
    const result = await layer.sendEvent({
      ...event,
      data: { transactionId: "t1" },
    })
    expect(result).toMatchObject({
      ok: false,
      error: { code: "job_invalid_payload" },
    })
    expect(sent).toHaveLength(0)
  })

  it("R-5: the event sent is the parsed one, without unknown fields", async () => {
    const { layer, sent } = setup()
    await layer.sendEvent({ ...event, data: { ...event.data, extra: "x" } })
    expect(sent[0].data).toEqual(event.data)
  })

  it("R-5: a provider failure returns an error and does not throw", async () => {
    const { layer } = setup(new Error("down"))
    expect(await layer.sendEvent(event)).toMatchObject({
      ok: false,
      error: { code: "job_send_failed" },
    })
  })

  it("R-5: logs the outcome by event name and never the payload", async () => {
    const ok = setup()
    await ok.layer.sendEvent(event)
    await ok.layer.sendEvent({ ...event, name: "x/y.z" })
    expect(ok.logs.entries.map((e) => [e.level, e.action])).toEqual([
      ["info", "job.send.succeeded"],
      ["warn", "job.send.rejected"],
    ])
    expect(ok.logs.entries[0]).toMatchObject({
      context: "lib.jobs",
      data: { event: "transactions/transaction.created" },
    })
    expect(JSON.stringify(ok.logs.entries)).not.toContain("t1")
  })

  it("L-3: a provider failure logs the error class, not its message", async () => {
    const { layer, logs } = setup(new TypeError("down t1"))
    await layer.sendEvent(event)
    expect(logs.entries[0]).toMatchObject({
      level: "error",
      data: { event: event.name, errorName: "TypeError" },
    })
    expect(JSON.stringify(logs.entries)).not.toContain("t1")
  })
})

describe("registerEvents", () => {
  it("T-5: rejects a schema without workspaceId", () => {
    const { layer } = setup()
    expect(() =>
      layer.registerEvents({ "a/b": z.object({ id: z.string() }) })
    ).toThrow(/workspaceId/)
  })

  it("T-5: rejects a schema that is not an object", () => {
    const { layer } = setup()
    expect(() => layer.registerEvents({ "a/b": z.string() })).toThrow(
      /workspaceId/
    )
  })

  it("T-5: registers nothing when one schema is invalid", async () => {
    const { layer } = setup()
    expect(() =>
      layer.registerEvents({
        "a/ok": z.object({ workspaceId: z.string() }),
        "a/bad": z.object({}),
      })
    ).toThrow()
    const result = await layer.sendEvent({
      name: "a/ok",
      data: { workspaceId: "w" },
    })
    expect(result.ok).toBe(false)
  })
})
