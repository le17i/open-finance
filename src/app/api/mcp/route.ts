/** Streamable HTTP endpoint of the MCP server. Composition lives here (ADR-0001, section 4.4). */
export function POST(request: Request): Promise<Response> {
  void request
  throw new Error("not implemented")
}

/** Not used by the stateless server; answers like POST for the transport to decide. */
export function GET(request: Request): Promise<Response> {
  void request
  throw new Error("not implemented")
}

/** Not used by the stateless server. */
export function DELETE(request: Request): Promise<Response> {
  void request
  throw new Error("not implemented")
}
