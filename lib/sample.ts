// Server-only: builds a sample executed envelope without calling a model.
//
// The negotiation is scripted, but everything else is real: the delegations,
// both agent signatures, the human co-signature, the payment mandate, the
// audit chain and the notary seal are produced by the same code a live run
// uses, with this instance's keys. So the sample verifies like a real one.

import type {
  Approval,
  DealTerms,
  Envelope,
  EnvelopeParty,
  Party,
  PublicMove,
} from "./types";
import { AuditLog } from "./audit";
import { draftContract } from "./contract";
import { agentDid, issueDelegation, principalKey } from "./delegation";
import { gateFor, sealEnvelope } from "./envelope";
import { tcvOf } from "./format";
import { hashOf, prove, shortId } from "./identity";
import { signMandate } from "./mpp";
import {
  DEFAULT_CONFIG,
  DEFAULT_GUARDRAIL_THRESHOLD,
  profileFor,
} from "./scenario";
import { hashContract, signAs } from "./signing";

const t = (
  price: number,
  volume: number,
  latency: number,
  term: number
): DealTerms => ({
  pricePerMillionTokens: price,
  monthlyVolumeMTokens: volume,
  latencySLAms: latency,
  uptimeSLApct: 99.9,
  termMonths: term,
});

const SCRIPT: Omit<PublicMove, "round">[] = [
  {
    party: "vendor",
    action: "open",
    terms: t(12, 1500, 150, 24),
    message:
      "We can reserve 1,500M tokens a month at $12 per 1M over 24 months, with a 150ms p99 and 99.9% uptime.",
  },
  {
    party: "buyer",
    action: "counter",
    terms: t(6.5, 900, 250, 12),
    message:
      "That is well above what we can pay. We propose 900M a month for 12 months at $6.50, with a 250ms p99.",
  },
  {
    party: "vendor",
    action: "counter",
    terms: t(9, 1200, 200, 18),
    message:
      "We can come down to $9 if you commit to 1,200M a month over 18 months. We will tighten latency to 200ms.",
  },
  {
    party: "buyer",
    action: "counter",
    terms: t(7.5, 1000, 200, 18),
    message:
      "We can accept 18 months and 1,000M a month. At that commitment we need $7.50.",
  },
  {
    party: "vendor",
    action: "counter",
    terms: t(7.9, 1000, 200, 18),
    message: "At 1,000M over 18 months we can do $7.90. That is close to our floor for this volume.",
  },
  {
    party: "buyer",
    action: "accept",
    terms: t(7.9, 1000, 200, 18),
    message: "Agreed at $7.90, 1,000M a month, 200ms p99, 99.9% uptime, 18 months.",
  },
];

const VERB: Record<string, string> = {
  open: "opened",
  counter: "countered",
  accept: "accepted",
  walk: "walked away",
};

export function buildSampleEnvelope(origin: string): Envelope {
  const envelopeId = shortId("env", 12);
  const log = new AuditLog();
  const threshold = DEFAULT_GUARDRAIL_THRESHOLD;

  const parties: EnvelopeParty[] = (["buyer", "vendor"] as Party[]).map((party) => {
    const p = profileFor(party);
    return {
      party,
      org: p.org,
      agentName: p.agentName,
      agentDid: agentDid(party),
      delegation: issueDelegation(party, DEFAULT_CONFIG[party], {
        origin,
        humanCosignAbove: party === "buyer" ? threshold : null,
      }),
    };
  });
  for (const p of parties) {
    log.append(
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
  for (const p of parties) {
    const other = parties.find((x) => x.party !== p.party)!;
    log.append(
      "delegation.verified",
      p.agentDid,
      `${p.agentName} verified ${other.agentName}'s delegation from ${other.org}`,
      { delegationId: other.delegation.id, ok: true }
    );
  }

  const transcript: PublicMove[] = SCRIPT.map((m, i) => ({ ...m, round: i + 1 }));
  for (const m of transcript) {
    const name = profileFor(m.party).agentName;
    log.append(
      `negotiation.${m.action}`,
      agentDid(m.party),
      `${name} ${VERB[m.action]} in round ${m.round}`,
      {
        round: m.round,
        terms: m.terms,
        tcv: tcvOf(m.terms),
        message: m.message,
        reasoningDigest: hashOf(`sample note ${m.round}`),
      }
    );
  }

  const terms = transcript[transcript.length - 1].terms;
  const contract = draftContract(terms, {
    buyer: agentDid("buyer"),
    vendor: agentDid("vendor"),
  });
  const contractHash = hashContract(contract);
  const tcv = contract.economics.tcv;
  log.append("contract.drafted", "smartsign", `Contract ${contract.id} drafted from the agreed terms`, {
    contractId: contract.id,
    contractHash,
    tcv,
  });

  const gate = gateFor(tcv, true, threshold);
  log.append(
    "governance.evaluated",
    "smartsign",
    "Contract value exceeds the buyer agent's autonomous limit — held for a human co-signature",
    { ...gate }
  );

  const buyer = parties[0];
  const approvalBody: Omit<Approval, "proof"> = {
    type: "SmartSignApproval/v1",
    envelopeId,
    contractHash,
    decision: "approved",
    tcv,
    threshold,
    approver: buyer.delegation.issuer,
    approvedAt: new Date().toISOString(),
  };
  const approval: Approval = {
    ...approvalBody,
    proof: prove(principalKey("buyer"), approvalBody),
  };
  log.append(
    "approval.granted",
    approval.approver.did,
    `${approval.approver.title} at ${approval.approver.org} co-signed the deal`,
    { tcv, threshold }
  );

  const signatures = parties.map((p) => {
    log.append(
      "authority.checked",
      p.agentDid,
      `${p.agentName} confirmed the deal is inside its delegated authority`,
      { delegationId: p.delegation.id, tcv, maxCommitment: p.delegation.authority.maxCommitment }
    );
    const signature = signAs(p.party, envelopeId, contractHash, p.delegation);
    log.append("signature.applied", p.agentDid, `${p.agentName} signed for ${p.org}`, {
      delegationId: p.delegation.id,
      contractHash,
      signature: signature.signature,
    });
    return signature;
  });

  const invoiceId = shortId("mpp_inv", 8);
  const txId = shortId("mpp_txn", 8);
  const mandate = signMandate(contract, {
    mandateId: shortId("mpp_mdt", 8),
    invoiceId,
    envelopeId,
    contractHash,
  });
  const amount = contract.economics.firstSettlement;
  log.append("payment.requested", agentDid("vendor"), `${contract.vendor.agentName} requested the first settlement`, { invoiceId, amount });
  log.append("payment.authorized", agentDid("buyer"), `${contract.buyer.agentName} signed a single-use payment mandate`, { mandateId: mandate.id, invoiceId, amount });
  log.append("payment.settled", "smartsign", "First payment settled (simulated rail)", { txId, amount });
  log.append("agreement.executed", "smartsign", `Agreement ${contract.id} executed and sealed`, {
    contractHash,
    signatures: signatures.length,
    settlementTxId: txId,
  });

  return sealEnvelope({
    version: "smartsign.envelope/v1",
    id: envelopeId,
    status: "EXECUTED",
    contract,
    contractHash,
    parties,
    gate,
    approval,
    signatures,
    settlement: { mandate, txId, amount },
    transcript,
    events: log.events,
  });
}
