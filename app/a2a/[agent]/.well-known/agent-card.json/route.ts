// A2A discovery: the agent card for one agent.

import { agentCard } from "@/lib/a2a";
import { partyOfSlug } from "@/lib/scenario";
import { json, originOf } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ agent: string }> }
) {
  const party = partyOfSlug((await params).agent);
  if (!party) return json({ error: "Unknown agent" }, 404);
  return json(agentCard(party, originOf(req)));
}
