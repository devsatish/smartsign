// MCP endpoint (Streamable HTTP, stateless, JSON responses).  POST /mcp

import { handleMcp } from "@/lib/mcp";
import { CORS, json, originOf } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

// No server-initiated stream is offered.
export function GET() {
  return new Response("Method Not Allowed", {
    status: 405,
    headers: { ...CORS, Allow: "POST, OPTIONS" },
  });
}

export async function POST(req: Request) {
  const rpc = await req.json().catch(() => null);
  if (!rpc || Array.isArray(rpc)) {
    return json(
      { jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } },
      400
    );
  }
  const reply = await handleMcp(
    rpc,
    originOf(req),
    req.headers.get("mcp-protocol-version")
  );
  if (reply.body === null) {
    return new Response(null, { status: reply.status, headers: CORS });
  }
  return json(reply.body, reply.status);
}
