import { describe, expect, it } from "vitest"
import { enUS } from "./en-us"
import { ptBR } from "./pt-br"

type Tree = { readonly [key: string]: string | Tree }

function flatten(tree: Tree, prefix = ""): Map<string, string> {
  const out = new Map<string, string>()
  for (const [key, value] of Object.entries(tree)) {
    const path = `${prefix}${key}`
    if (typeof value === "string") out.set(path, value)
    else for (const entry of flatten(value, `${path}.`)) out.set(...entry)
  }
  return out
}

const params = (text: string) =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort()

const UNTRANSLATED = /TODO|TBD|FIXME|XXX|\[missing\]|^\s*$/i

describe("dictionaries", () => {
  const en = flatten(enUS)
  const pt = flatten(ptBR)

  it("BR-15: pt-BR has exactly the en-US keys", () => {
    expect([...pt.keys()].sort()).toEqual([...en.keys()].sort())
  })

  it("BR-15: no value is empty or an untranslated placeholder", () => {
    for (const [locale, entries] of [
      ["en-US", en],
      ["pt-BR", pt],
    ] as const) {
      for (const [key, value] of entries) {
        expect(UNTRANSLATED.test(value), `${locale} ${key}`).toBe(false)
      }
    }
  })

  it("BR-15: every pt-BR text has the same {params} as en-US", () => {
    for (const [key, value] of en) {
      expect(params(pt.get(key) ?? ""), key).toEqual(params(value))
    }
  })

  it("BR-15: has the common namespace in both locales", () => {
    expect(Object.keys(enUS)).toContain("common")
    expect(Object.keys(ptBR)).toContain("common")
  })
})
