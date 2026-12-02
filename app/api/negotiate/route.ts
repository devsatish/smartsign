// Phase 1: delegation → autonomous negotiation → contract draft → governance
// gate. Streams every event over SSE and ends by emitting a sealed draft,
// which is the only thing the finalize phase will accept.

import { sseResponse, sleep } from "@/lib/sse";
import { runNegotiation } from "@/lib/negotiation";
import { draftContract } from "@/lib/contract";
import {
  DEFAULT_GUARDRAIL_THRESHOLD,
  profileFor,
  sanitizeConfig,
} from "@/lib/scenario";
import { AuditLog } from "@/lib/audit";
import { agentDid, inspectDelegation, issueDelegation } from "@/lib/delegation";
import { gateFor, sealDraft } from "@/lib/envelope";
import { hashContract } from "@/lib/signing";
import { shortId } from "@/lib/identity";
import { originOf } from "@/lib/http";
import type { EnvelopeParty, Party } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    guardrailEnabled?: boolean;
    guardrailThreshold?: number;
    config?: unknown;
  };
  const guardrailEnabled = Boolean(body.guardrailEnabled);
  const given = Number(body.guardrailThreshold);
  const guardrailThreshold =
    Number.isFinite(given) && given >= 0 ? given : DEFAULT_GUARDRAIL_THRESHOLD;
  const config = sanitizeConfig(body.config);
  const origin = originOf(req);

  return sseResponse(async (emit) => {
    const envelopeId = shortId("env", 12);
    const log = new AuditLog();
    const audit = async (
      type: string,
      actor: string,
      summary: string,
      data: Record<string, unknown> = {}
    ) => {
      await emit({ type: "audit", event: log.append(type, actor, summary, data) });
    };

    await emit({
      type: "status",
      phase: "negotiating",
      text: "Each company is authorizing its agent…",
    });

    // Each principal signs a delegation for this engagement. Only the buyer's
    // policy carries a human co-sign threshold — that is the guardrail.
    const parties: EnvelopeParty[] = (["buyer", "vendor"] as Party[]).map(
      (party) => {
        const p = profileFor(party);
        return {
          party,
          org: p.org,
          agentName: p.agentName,
          agentDid: agentDid(party),
          delegation: issueDelegation(party, config[party], {
            origin,
            humanCosignAbove:
              party === "buyer" && guardrailEnabled ? guardrailThreshold : null,
          }),
        };
      }
    );
    await emit({ type: "parties", parties });
    for (const p of parties) {
      await audit(
        "delegation.issued",
        p.delegation.issuer.did,
        `${p.delegation.issuer.title} at ${p.org} delegated authority to ${p.agentName}`,
        {
          delegationId: p.delegation.id,
          agent: p.agentDid,
          maxCommitment: p.delegation.authority.maxCommitment,
          humanCosignAbove: p.delegation.authority.humanCosignAbove,
          expiresAt: p.delegation.expiresAt,
        }
      );
    }
    await sleep(500);

    // Before a word is exchanged, each agent checks the other's credential.
    await emit({
      type: "status",
      phase: "negotiating",
      text: "The agents are checking each other's authorization…",
    });
    for (const p of parties) {
      const other = parties.find((x) => x.party !== p.party)!;
      const insp = inspectDelegation(other.delegation, new Date().toISOString(), 0);
      const ok = insp.signatureValid && insp.issuerMatchesProof && insp.activeAt && insp.canSign;
      await audit(
        "delegation.verified",
        p.agentDid,
        `${p.agentName} verified ${other.agentName}'s delegation from ${other.org}`,
        { delegationId: other.delegation.id, ok }
      );
      if (!ok) throw new Error(`${other.agentName}'s delegation failed verification.`);
    }
    await sleep(600);

    const result = await runNegotiation(emit, {
      config,
      contextId: envelopeId,
      audit,
    });
    if (result.outcome !== "agreed" || !result.terms) return;

    await emit({
      type: "status",
      phase: "drafting",
      text: "Terms agreed. Writing the contract…",
    });
    await sleep(900);

    const contract = draftContract(result.terms, {
      buyer: agentDid("buyer"),
      vendor: agentDid("vendor"),
    });
    const contractHash = hashContract(contract);
    await emit({ type: "contract", contract });
    await audit("contract.drafted", "smartsign", `Contract ${contract.id} drafted from the agreed terms`, {
      contractId: contract.id,
      contractHash,
      tcv: contract.economics.tcv,
    });
    await sleep(700);

    const gate = gateFor(contract.economics.tcv, guardrailEnabled, guardrailThreshold);
    const triggered = gate.decision === "approval_required";
    await emit({
      type: "status",
      phase: "gate",
      text: triggered
        ? "This deal needs a person to approve it."
        : "No approval needed. Moving on to signing.",
    });
    await audit(
      "governance.evaluated",
      "smartsign",
      triggered
        ? "Contract value exceeds the buyer agent's autonomous limit — held for a human co-signature"
        : "Contract value is within the buyer agent's autonomous limit",
      { ...gate }
    );
    await sleep(500);

    await emit({
      type: "draft",
      draft: sealDraft({
        envelopeId,
        contract,
        contractHash,
        parties,
        gate,
        transcript: result.transcript,
        events: log.events,
      }),
    });
    await emit({ type: "gate", ...gate });
  });
}
