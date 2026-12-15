/** A tree of translated texts: namespaces and keys, with strings as leaves. */
export type Messages = { readonly [key: string]: string | Messages }

/** Every dot path to a text in a dictionary, e.g. `common.actions.continue`. */
export type TranslationKey<T> = {
  [K in keyof T & string]: T[K] extends string
    ? K
    : `${K}.${TranslationKey<T[K]>}`
}[keyof T & string]

/** Values for the `{name}` placeholders of a text. */
export type TranslationParams = Readonly<Record<string, string | number>>

/** Looks up a text by key and fills its placeholders. */
export type Translator<T extends Messages> = (
  key: TranslationKey<T>,
  params?: TranslationParams
) => string

const PLACEHOLDER = /\{(\w+)\}/g

/**
 * Builds a typed translator over one locale's dictionary.
 *
 * Texts are plain strings: placeholders like `{name}` are replaced with the given values as
 * text, never as markup (R-9). A placeholder without a value stays as it is, and an unknown
 * key returns the key itself, so a missing text never breaks a page.
 *
 * @param dictionary - The dictionary of the request's locale.
 * @returns `t(key, params?)`, typed by the dictionary's keys.
 */
export function createTranslator<T extends Messages>(
  dictionary: T
): Translator<T> {
  return (key, params) => {
    const text = lookup(dictionary, key)
    if (text === undefined) return key
    // One pass over the original text, so a value that looks like `{x}` is not expanded again.
    return text.replace(PLACEHOLDER, (match, name: string) =>
      params && Object.hasOwn(params, name) ? String(params[name]) : match
    )
  }
}

function lookup(dictionary: Messages, key: string): string | undefined {
  let node: string | Messages | undefined = dictionary
  for (const part of key.split(".")) {
    // Own properties only: `__proto__` or `constructor` never reach the prototype.
    if (typeof node !== "object" || !Object.hasOwn(node, part)) return undefined
    node = node[part]
  }
  return typeof node === "string" ? node : undefined
}
