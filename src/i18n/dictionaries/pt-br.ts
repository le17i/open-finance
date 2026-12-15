import { type Dictionary } from "./en-us"

// `satisfies` makes a missing or extra key fail `pnpm typecheck` (BR-15).
/** The pt-BR texts. */
export const ptBR = {
  common: {
    appName: "Open Finance",
    actions: {
      continue: "Continuar",
      back: "Voltar",
      finish: "Concluir",
      edit: "Editar",
      save: "Salvar",
      cancel: "Cancelar",
      tryAgain: "Tentar novamente",
    },
    states: {
      loading: "Carregando…",
      error: "Algo deu errado. Tente novamente.",
    },
    progress: {
      step: "Etapa {current} de {total}",
    },
    languages: {
      "en-US": "English (United States)",
      "pt-BR": "Português (Brasil)",
    },
  },
} satisfies Dictionary
