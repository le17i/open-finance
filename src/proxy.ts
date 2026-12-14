import type { NextRequest, NextResponse } from "next/server"

/** Stub: implemented in Phase 3 (ADR-0001). */
export async function proxy(request: NextRequest): Promise<NextResponse> {
  void request
  throw new Error("not implemented")
}

export const config = { matcher: [] as string[] }
