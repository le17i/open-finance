import "server-only"
import type { NextRequest, NextResponse } from "next/server"

/** Outcome of refreshing the session in the proxy. */
export type ProxySession = {
  user: { id: string } | null
  response: NextResponse
}

/**
 * Stub: implemented in Phase 3 (ADR-0001).
 *
 * @param request - The incoming request.
 * @returns The verified user (or `null`) and the response carrying refreshed cookies.
 */
export async function updateSession(
  request: NextRequest
): Promise<ProxySession> {
  void request
  throw new Error("not implemented")
}
