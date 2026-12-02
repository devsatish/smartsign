// Directory of the agents on this deployment and how to reach them.

import { describeAgent, MCP_CURRENT, TOOLS } from "@/lib/mcp";
import { A2A_VERSION } from "@/lib/a2a";
import { didOf, usingDemoSeed } from "@/lib/identity";
import { json, originOf } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  const origin = originOf(req);
  return json({
    agents: [describeAgent("buyer", origin), describeAgent("vendor", origin)],
    a2aVersion: A2A_VERSION,
    mcp: {
      endpoint: `${origin}/mcp`,
      protocolVersion: MCP_CURRENT,
      tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description })),
    },
    notaryDid: didOf("notary"),
    demoKeys: usingDemoSeed,
  });
}
