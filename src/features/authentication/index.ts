import "server-only"

export {
  decideConsentAction,
  getConsentRequestAction,
  signInWithGoogleAction,
  signOutAction,
} from "./actions"
export { callbackQuerySchema } from "./schemas"
export type { CallbackQuery, ConsentDecision } from "./schemas"
export { completeSignIn } from "./service"
export type { SignInDeps, SignInOutcome } from "./service"
export type { ConsentRequest } from "./service"
