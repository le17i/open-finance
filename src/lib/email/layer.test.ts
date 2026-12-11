import { z } from "zod"
import { describe, expect, it } from "vitest"
import { createFakeLoggerFactory } from "@/server/observability"
import { createFakeEmailClient } from "./fake"
import { createEmailLayer, type EmailTemplate } from "./layer"

const welcome: EmailTemplate = {
  props: z.object({ userId: z.string().min(1) }),
  subject: () => "Welcome",
  render: async ({ userId }: { userId: string }) => ({
    html: `<p>Hi ${userId}</p>`,
    text: "Hi",
  }),
}

function setup(failWith?: Error) {
  const { client, sent } = createFakeEmailClient()
  const logs = createFakeLoggerFactory()
  const layer = createEmailLayer({
    client: failWith
      ? {
          send: async () => {
            throw failWith
          },
        }
      : client,
    from: "Open Finance <noreply@example.com>",
    createLogger: logs.createLogger,
  })
  layer.registerTemplates({
    welcome,
    odd: { ...welcome, subject: () => "a\r\nBcc: x@y.z" },
  })
  return { layer, sent, logs }
}

const input = {
  to: "jane@example.com",
  template: "welcome",
  props: { userId: "u1" },
}

describe("sendMail", () => {
  it("R-4: sends the rendered template to the recipient", async () => {
    const { layer, sent } = setup()
    expect(await layer.sendMail(input)).toEqual({
      ok: true,
      data: { sent: true },
    })
    expect(sent).toEqual([
      {
        from: "Open Finance <noreply@example.com>",
        to: ["jane@example.com"],
        subject: "Welcome",
        html: "<p>Hi u1</p>",
        text: "Hi",
      },
    ])
  })

  it("R-4: accepts several recipients", async () => {
    const { layer, sent } = setup()
    await layer.sendMail({ ...input, to: ["a@example.com", "b@example.com"] })
    expect(sent[0].to).toEqual(["a@example.com", "b@example.com"])
  })

  it.each(["not-an-email", "", "a@b.co\r\nBcc: x@y.z"])(
    "R-4: the recipient %j is rejected and nothing is sent",
    async (to) => {
      const { layer, sent } = setup()
      const result = await layer.sendMail({ ...input, to })
      expect(result).toMatchObject({
        ok: false,
        error: { code: "email_invalid_input" },
      })
      expect(sent).toHaveLength(0)
    }
  )

  it("R-4: no recipients and too many recipients are rejected", async () => {
    const { layer, sent } = setup()
    const many = Array.from({ length: 51 }, (_, i) => `u${i}@example.com`)
    for (const to of [[], many]) {
      expect(await layer.sendMail({ ...input, to })).toMatchObject({
        error: { code: "email_invalid_input" },
      })
    }
    expect(sent).toHaveLength(0)
  })

  it("R-4: a subject with a line break is rejected", async () => {
    const { layer, sent } = setup()
    const result = await layer.sendMail({ ...input, template: "odd" })
    expect(result).toMatchObject({
      ok: false,
      error: { code: "email_invalid_input" },
    })
    expect(sent).toHaveLength(0)
  })

  it("R-4: an unknown template is rejected", async () => {
    const { layer, sent } = setup()
    expect(await layer.sendMail({ ...input, template: "nope" })).toMatchObject({
      ok: false,
      error: { code: "email_unknown_template" },
    })
    expect(sent).toHaveLength(0)
  })

  it("R-4: invalid props are rejected", async () => {
    const { layer, sent } = setup()
    expect(await layer.sendMail({ ...input, props: {} })).toMatchObject({
      error: { code: "email_invalid_input" },
    })
    expect(sent).toHaveLength(0)
  })

  it("R-4: a provider failure returns an error and does not throw or leak its message", async () => {
    const { layer } = setup(
      new Error("provider says jane@example.com is blocked")
    )
    const result = await layer.sendMail(input)
    expect(result).toMatchObject({
      ok: false,
      error: { code: "email_provider_failed" },
    })
    expect(JSON.stringify(result)).not.toContain("blocked")
  })

  it("R-4: logs never contain the recipient, subject or body", async () => {
    const ok = setup()
    await ok.layer.sendMail(input)
    const failed = setup(new Error("boom jane@example.com"))
    await failed.layer.sendMail(input)
    await failed.layer.sendMail({ ...input, to: "bad" })
    const text = JSON.stringify([...ok.logs.entries, ...failed.logs.entries])
    expect(text).not.toContain("jane@example.com")
    expect(text).not.toContain("Welcome")
    expect(text).not.toContain("<p>")
    expect(ok.logs.entries[0]).toMatchObject({
      level: "info",
      context: "lib.email",
      action: "email.send.succeeded",
      data: { template: "welcome" },
    })
  })

  it("L-4: a missing sender address is reported as not configured", async () => {
    const { client, sent } = createFakeEmailClient()
    const logs = createFakeLoggerFactory()
    const layer = createEmailLayer({
      client,
      from: "",
      createLogger: logs.createLogger,
    })
    layer.registerTemplates({ welcome })
    expect(await layer.sendMail(input)).toMatchObject({
      ok: false,
      error: { code: "email_not_configured" },
    })
    expect(sent).toHaveLength(0)
  })

  it("L-3: a provider failure logs the error class, not its message", async () => {
    const { layer, logs } = setup(new TypeError("boom jane@example.com"))
    await layer.sendMail(input)
    expect(logs.entries[0]).toMatchObject({
      level: "error",
      data: { template: "welcome", errorName: "TypeError" },
    })
    expect(JSON.stringify(logs.entries)).not.toContain("jane@example.com")
  })
})
