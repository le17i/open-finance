"use server"

import type { Result } from "@/lib/result"

/** Starts Google OAuth with PKCE and redirects to the provider URL. Takes no input. */
export async function signInWithGoogleAction(): Promise<Result<null>> {
  throw new Error("not implemented")
}

/** Ends this session only (scope local), then redirects to `/`. Needs only a session. */
export async function signOutAction(): Promise<Result<null>> {
  throw new Error("not implemented")
}
