/** The en-US texts. Its shape is the contract every other locale must satisfy (BR-15). */
export const enUS = {
  common: {
    appName: "Open Finance",
    actions: {
      continue: "Continue",
      back: "Back",
      finish: "Finish",
      edit: "Edit",
      save: "Save",
      cancel: "Cancel",
      tryAgain: "Try again",
    },
    states: {
      loading: "Loading…",
      error: "Something went wrong. Please try again.",
    },
    progress: {
      step: "Step {current} of {total}",
    },
    languages: {
      "en-US": "English (United States)",
      "pt-BR": "Português (Brasil)",
    },
  },
}

/** The shape of a dictionary: the en-US keys with text values. */
export type Dictionary = typeof enUS
