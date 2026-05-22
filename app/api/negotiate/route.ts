// Phase 1: autonomous negotiation → contract draft → governance gate.
// Streams every event over SSE. Ends after emitting the gate decision.

import { sseResponse, sleep } from "@/lib/sse";
import { runNegotiation } from "@/lib/negotiation";
import { draftContract } from "@/lib/contract";
import { DEFAULT_GUARDRAIL_THRESHOLD } from "@/lib/scenario";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    guardrailEnabled?: boolean;
    guardrailThreshold?: number;
  };
  const guardrailEnabled = Boolean(body.guardrailEnabled);
  const guardrailThreshold =
    Number(body.guardrailThreshold) || DEFAULT_GUARDRAIL_THRESHOLD;

  return sseResponse(async (emit) => {
    await emit({
      type: "status",
      phase: "negotiating",
      text: "Opening a secure agent-to-agent negotiation channel…",
    });
    await sleep(700);

    const result = await runNegotiation(emit);
    if (result.outcome !== "agreed" || !result.terms) return;

    await emit({
      type: "status",
      phase: "drafting",
      text: "Terms agreed — drafting the contract…",
    });
    await sleep(1000);

    const contract = draftContract(result.terms);
    await emit({ type: "contract", contract });
    await sleep(800);

    const tcv = contract.economics.tcv;
    const triggered = guardrailEnabled && tcv > guardrailThreshold;

    await emit({
      type: "status",
      phase: "gate",
      text: triggered
        ? "Governance guardrail triggered — human approval required."
        : "Governance check cleared — proceeding to execution.",
    });
    await sleep(600);

    await emit({
      type: "gate",
      decision: triggered ? "approval_required" : "auto",
      tcv,
      threshold: guardrailThreshold,
      guardrailEnabled,
    });
  });
}
