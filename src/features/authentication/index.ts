import "server-only"

export {
  decideConsentAction,
  getConsentRequestAction,
  signInWithGoogleAction,
  signOutAction,
} from "./actions"
export { callbackQuerySchema, returnPathSchema } from "./schemas"
export {
  RETURN_PATH_COOKIE,
  storeReturnPath,
  takeReturnPath,
} from "./return-path"
export type { CallbackQuery, ConsentDecision } from "./schemas"
export { completeSignIn } from "./service"
export type { SignInDeps, SignInOutcome } from "./service"
export type { ConsentRequest } from "./service"
