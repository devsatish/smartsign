// A2A (Agent2Agent protocol v1.0) JSON-RPC endpoint for one agent.
//   POST /a2a/atlas   ·   POST /a2a/nimbus
// The agent card is at /a2a/<agent>/.well-known/agent-card.json.

import { A2A_VERSION, agentCard, handleA2A, type JsonRpcRequest } from "@/lib/a2a";
import { partyOfSlug } from "@/lib/scenario";
import { CORS, json, originOf } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

type Ctx = { params: Promise<{ agent: string }> };

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export async function GET(req: Request, { params }: Ctx) {
  const party = partyOfSlug((await params).agent);
  if (!party) return json({ error: "Unknown agent" }, 404);
  return json(agentCard(party, originOf(req)));
}

export async function POST(req: Request, { params }: Ctx) {
  const party = partyOfSlug((await params).agent);
  if (!party) return json({ error: "Unknown agent" }, 404);

  const body = (await req.json().catch(() => null)) as JsonRpcRequest | null;
  if (!body) {
    return json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
  }

  // A client that names a version must name one we speak. (A missing header is
  // tolerated so the endpoint is easy to try with curl.)
  const version = req.headers.get("a2a-version");
  if (version && version !== A2A_VERSION) {
    return json({
      jsonrpc: "2.0",
      id: body.id ?? null,
      error: {
        code: -32009,
        message: `VersionNotSupportedError: this agent speaks A2A ${A2A_VERSION}`,
      },
    });
  }

  try {
    const { response } = await handleA2A(party, body);
    return json(response, 200, { "A2A-Version": A2A_VERSION });
  } catch (e) {
    return json({
      jsonrpc: "2.0",
      id: body.id ?? null,
      error: {
        code: -32603,
        message: e instanceof Error ? e.message : "Internal error",
      },
    });
  }
}
