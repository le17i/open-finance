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
})
