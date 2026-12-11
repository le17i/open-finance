import { describe, expect, it } from "vitest"
import { REDACTED, redact } from "./redact"

describe("redact", () => {
  it.each([
    "name",
    "fullName",
    "email",
    "phone",
    "address",
    "document",
    "cpf",
    "cardNumber",
    "accountNumber",
    "iban",
    "description",
    "token",
    "password",
    "authorization",
    "apiKey",
    "secret",
    "cookie",
  ])("R-9: key %s is redacted", (key) => {
    expect(redact({ [key]: "value" })).toEqual({ [key]: REDACTED })
  })

  it("R-9: keys match in any letter case and style", () => {
    expect(redact({ EMAIL: "a", card_number: "b", "Full-Name": "c" })).toEqual({
      EMAIL: REDACTED,
      card_number: REDACTED,
      "Full-Name": REDACTED,
    })
  })

  it("R-9: sensitive keys are redacted at any depth and in arrays", () => {
    expect(redact({ a: { b: [{ email: "x@y.z", walletId: "w1" }] } })).toEqual({
      a: { b: [{ email: REDACTED, walletId: "w1" }] },
    })
  })

  it("R-9: an email inside a string is scrubbed", () => {
    expect(redact({ note2: "sent to jane.doe@example.com today" })).toEqual({
      note2: `sent to ${REDACTED} today`,
    })
  })

  it.each(["4111 1111 1111 1111", "4111-1111-1111-1111", "12345678901"])(
    "R-9: the number %s inside a string is scrubbed",
    (digits) => {
      expect(redact({ text: `paid with ${digits}.` })).toEqual({
        text: `paid with ${REDACTED}.`,
      })
    }
  )

  it("R-9: ids, amounts, balances and flags pass through unchanged", () => {
    const data = {
      userId: "0b0e6f7a-4c5d-4e8f-9a1b-2c3d4e5f6a7b",
      workspaceId: "w1",
      walletId: "w2",
      transactionId: "12345678901234",
      amount: 123456789012,
      balance: -50,
      currency: "BRL",
      paid: true,
      closedAt: null,
    }
    expect(redact(data)).toEqual(data)
  })

  it("R-9: does not mutate the input", () => {
    const data = { email: "a@b.co" }
    redact(data)
    expect(data).toEqual({ email: "a@b.co" })
  })

  it("R-9: circular references and deep nesting do not throw", () => {
    const loop: Record<string, unknown> = { a: 1 }
    loop.self = loop
    expect(() => redact(loop)).not.toThrow()
    let deep: Record<string, unknown> = { id: 1 }
    for (let i = 0; i < 50; i++) deep = { next: deep }
    expect(() => redact(deep)).not.toThrow()
  })

  it("R-9: an Error keeps its name and a scrubbed message", () => {
    expect(redact({ cause: new TypeError("bad user a@b.co") })).toEqual({
      cause: { name: "TypeError", message: `bad user ${REDACTED}` },
    })
  })

  describe("audit findings", () => {
    it("H-1: only id-shaped values under an id key pass; others are scrubbed", () => {
      expect(
        redact({
          userId: "maria@example.com",
          validId: "4111 1111 1111 1111",
          paid: "joao@example.com",
          walletId: "0b0e6f7a-4c5d-4e8f-9a1b-2c3d4e5f6a7b",
          order_id: "ord_123",
        })
      ).toEqual({
        userId: REDACTED,
        validId: REDACTED,
        paid: REDACTED,
        walletId: "0b0e6f7a-4c5d-4e8f-9a1b-2c3d4e5f6a7b",
        order_id: "ord_123",
      })
    })

    it("H-2: a very long string is scrubbed in linear time and bounded", () => {
      const started = performance.now()
      const out = redact({ text: "a".repeat(200_000) }) as { text: string }
      expect(performance.now() - started).toBeLessThan(500)
      expect(out.text.length).toBeLessThan(5_000)
      const many = redact({ text: "@".repeat(100_000) + "x" }) as {
        text: string
      }
      expect(many.text.length).toBeLessThan(5_000)
    })

    it("H-2: emails are still found next to other text", () => {
      expect(redact({ t: "a b@c.co, d e.f@g.hi!" })).toEqual({
        t: `a ${REDACTED}, d ${REDACTED}!`,
      })
    })

    it.each([
      "123.456.789-09",
      "(11) 91234-5678",
      "4111/1111/1111/1111",
      "4111.1111.1111.1111",
      "٤١١١١١١١١١١١١١١١",
      "４１１１１１１１１１１１１１１１",
    ])("M-1: the number %s inside a string is scrubbed", (digits) => {
      expect(redact({ t: `call ${digits} now` })).toEqual({
        t: `call ${REDACTED} now`,
      })
    })

    it("M-1: dates and short numbers are kept", () => {
      expect(redact({ t: "2026-12-11 at 10:30, code 123456" })).toEqual({
        t: "2026-12-11 at 10:30, code 123456",
      })
    })

    it.each([
      "ownerName",
      "displayName",
      "billingAddress",
      "phoneNumber",
      "e.mail",
      "e\u200bmail",
      "\uff45mail",
      "customerEmail",
      "userPassword",
    ])("M-2: key %j is redacted", (key) => {
      expect(redact({ [key]: "value" })).toEqual({ [key]: REDACTED })
    })

    it("M-5: an email or a long number used as a key is scrubbed", () => {
      expect(redact({ "jane@example.com": 1, "4111111111111111": 2 })).toEqual({
        [REDACTED]: 2,
      })
    })

    it("L-1: an Error name is scrubbed too", () => {
      const error = new Error("x")
      error.name = "Failed for jane@example.com"
      expect(redact({ error })).toEqual({
        error: { name: `Failed for ${REDACTED}`, message: "x" },
      })
    })
  })

  it.each([
    "notes",
    "memo",
    "merchant",
    "payee",
    "pixKey",
    "cvv",
    "jwt",
    "street",
    "cep",
    "birthDate",
  ])("R-9: finance key %s is redacted", (key) => {
    expect(redact({ [key]: "value" })).toEqual({ [key]: REDACTED })
  })

  it.each([
    ["cardId", "4111111111111111"],
    ["cpfId", "12345678909"],
    ["tokenId", "eyJhbGciOi.eyJzdWIiOiIx.c2ln"],
    ["a-id", "joao.silva.souza"],
  ])("R-9: id key %s does not keep a personal-looking value", (key, value) => {
    expect(redact({ [key]: value })).toEqual({ [key]: REDACTED })
  })

  it("R-9: a number with spaces around dashes is redacted", () => {
    expect(redact({ text: "4111 - 1111 - 1111 - 1111" })).toEqual({
      text: REDACTED,
    })
  })
})
