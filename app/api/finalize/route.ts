// Phase 2: (human co-signature) → authority check → Ed25519 signing → MPP
// settlement → sealed envelope.
//
// This route signs nothing it cannot trace back to a real negotiation: the
// draft must carry an intact notary seal, the deal must sit inside each
// agent's delegation and its private limits, and a required human approval
// must actually be given.

import { sseResponse, sleep } from "@/lib/sse";
import { signAs } from "@/lib/signing";
import { runSettlement } from "@/lib/mpp";
import { AuditLog } from "@/lib/audit";
import { checkDraft, sealEnvelope } from "@/lib/envelope";
import {
  constraintsCommitment,
  inspectDelegation,
  principalKey,
} from "@/lib/delegation";
import { prove } from "@/lib/identity";
import { checkTerms } from "@/lib/policy";
import { sanitizeConfig } from "@/lib/scenario";
import type { Approval, SealedDraft, SignatureRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    draft?: SealedDraft;
    config?: unknown;
    approve?: boolean;
  };
  const draft = body.draft;
  const config = sanitizeConfig(body.config);

  return sseResponse(async (emit) => {
    const problem = checkDraft(draft);
    if (problem || !draft) {
      await emit({
        type: "error",
        message: `Refusing to sign. ${problem ?? "No draft supplied."}`,
      });
      return;
    }

    const { envelopeId, contract, contractHash, parties, gate, transcript } = draft;
    const tcv = contract.economics.tcv;
    const log = new AuditLog(draft.events);
    const audit = async (
      type: string,
      actor: string,
      summary: string,
      data: Record<string, unknown> = {}
    ) => {
      await emit({ type: "audit", event: log.append(type, actor, summary, data) });
    };

    // -- governance: a required human co-signature must really be given.
    let approval: Approval | null = null;
    if (gate.decision === "approval_required") {
      if (body.approve !== true) {
        await emit({
          type: "error",
          message:
            "Refusing to sign. This deal exceeds the agent's autonomous limit and has no human approval.",
        });
        return;
      }
      const buyer = parties.find((p) => p.party === "buyer")!;
      const approvalBody: Omit<Approval, "proof"> = {
        type: "SmartSignApproval/v1",
        envelopeId,
        contractHash,
        decision: "approved",
        tcv,
        threshold: gate.threshold,
        approver: buyer.delegation.issuer,
        approvedAt: new Date().toISOString(),
      };
      approval = { ...approvalBody, proof: prove(principalKey("buyer"), approvalBody) };
      await emit({ type: "approval", approval });
      await audit(
        "approval.granted",
        approval.approver.did,
        `${approval.approver.title} at ${approval.approver.org} co-signed the deal`,
        { tcv, threshold: gate.threshold }
      );
    }

    // -- authority: each agent re-checks the deal before it puts its key to it.
    await emit({
      type: "status",
      phase: "signing",
      text: "Each agent is checking the deal against what it is allowed to sign…",
    });
    await sleep(800);
    for (const p of parties) {
      const d = p.delegation;
      const insp = inspectDelegation(d, new Date().toISOString(), tcv);
      const bounds = config[p.party];
      const reasons: string[] = [];
      if (!insp.signatureValid || !insp.issuerMatchesProof) reasons.push("its delegation is not validly signed");
      if (!insp.activeAt) reasons.push("its delegation has expired");
      if (!insp.canSign) reasons.push("its delegation does not allow signing");
      if (!insp.withinCommitment) reasons.push("the deal exceeds its commitment ceiling");
      if (constraintsCommitment(d.id, bounds) !== d.constraintsCommitment) {
        reasons.push("its private limits do not match the ones committed in its delegation");
      } else {
        reasons.push(...checkTerms(bounds, contract.terms).map((v) => v.text));
      }
      if (reasons.length) {
        await audit("signature.refused", p.agentDid, `${p.agentName} refused to sign`, {
          reasons,
        });
        await emit({
          type: "error",
          message: `${p.agentName} refused to sign: ${reasons.join("; ")}.`,
        });
        return;
      }
      await audit(
        "authority.checked",
        p.agentDid,
        `${p.agentName} confirmed the deal is inside its delegated authority`,
        { delegationId: d.id, tcv, maxCommitment: d.authority.maxCommitment }
      );
    }

    // -- signing
    const signatures: SignatureRecord[] = [];
    for (const p of parties) {
      await emit({
        type: "status",
        phase: "signing",
        text: `${p.agentName} is signing the contract…`,
      });
      await sleep(900);
      const signature = signAs(p.party, envelopeId, contractHash, p.delegation);
      signatures.push(signature);
      await emit({ type: "signature", signature });
      await audit("signature.applied", p.agentDid, `${p.agentName} signed for ${p.org}`, {
        delegationId: p.delegation.id,
        contractHash,
        signature: signature.signature,
      });
      await sleep(900);
    }

    await emit({
      type: "status",
      phase: "settling",
      text: "Both signatures check out. Making the first payment…",
    });
    await sleep(800);

    const { settlementTxId, mandate } = await runSettlement(contract, emit, {
      envelopeId,
      contractHash,
      audit,
    });

    const executedAt = new Date().toISOString();
    await audit("agreement.executed", "smartsign", `Agreement ${contract.id} executed and sealed`, {
      contractHash,
      signatures: signatures.length,
      settlementTxId,
    });

    const envelope = sealEnvelope({
      version: "smartsign.envelope/v1",
      id: envelopeId,
      status: "EXECUTED",
      contract,
      contractHash,
      parties,
      gate,
      approval,
      signatures,
      settlement: {
        mandate,
        txId: settlementTxId,
        amount: contract.economics.firstSettlement,
      },
      transcript,
      events: log.events,
    });
    await emit({ type: "envelope", envelope });

    await emit({
      type: "executed",
      receipt: {
        agreementId: contract.id,
        status: "EXECUTED",
        contractHash,
        signatures: signatures.length,
        settlementTxId,
        executedAt,
        tcv,
        firstSettlement: contract.economics.firstSettlement,
      },
    });
  });
}
