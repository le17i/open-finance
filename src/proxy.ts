import { NextResponse, type NextRequest } from "next/server"
import { updateSession } from "@/lib/supabase/proxy"

const PUBLIC_PATHS = new Set([
  "/",
  "/sign-in",
  "/auth/callback",
  "/api/mcp",
  // MCP discovery (RFC 9728): clients read it before they have a token.
  "/api/mcp/oauth-protected-resource",
  "/.well-known/oauth-protected-resource",
  "/.well-known/oauth-protected-resource/api/mcp",
])

/** True when the path is a plain same-origin path that is safe to return to after sign-in (T-6). */
function isSafeReturnPath(path: string): boolean {
  return (
    path.startsWith("/") &&
    !path.startsWith("//") &&
    !path.includes("\\") &&
    !/%2f|%5c/i.test(path)
  )
}

/**
 * Refreshes the session on every matched request and sends anonymous users
 * on protected paths to `/sign-in`. It never touches the database.
 *
 * @param request - The incoming request.
 * @returns The response with refreshed cookies, or a redirect to `/sign-in`.
 */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  const { user, response } = await updateSession(request)
  const { pathname, search } = request.nextUrl
  if (user || PUBLIC_PATHS.has(pathname)) return response

  const signIn = new URL("/sign-in", request.url)
  const target = `${pathname}${search}`
  if (isSafeReturnPath(target)) signIn.searchParams.set("next", target)
  const redirect = NextResponse.redirect(signIn)
  // Keep cookies the refresh may have cleared.
  for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie)
  return redirect
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)",
  ],
}
