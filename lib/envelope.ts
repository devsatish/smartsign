// Server-only: sealing and verifying agreement envelopes.
//
// An envelope is the portable record of one agreement: the contract, who the
// parties' agents are, the authority each was acting under, every signature,
// and a hash-chained audit trail — sealed by the SmartSign notary key.
//
// `verifyEnvelope` checks two things. First, that the envelope is internally
// consistent: every key it needs is recoverable from a did:key, so the
// signatures can be checked from the file alone. Second, that those keys are
// the ones this instance knows — its notary, its agents, their principals.
// Without the second part a forger could sign a whole envelope with keys of
// their own and have it "verify". In production that registry would be an
// external trust anchor (for example an ID tied to each company's domain).

import type {
  Approval,
  Envelope,
  EnvelopeParty,
  GateDecision,
  PaymentMandate,
  Seal,
  SealedDraft,
  VerifyCheck,
  VerifyReport,
} from "./types";
import { verifyChain } from "./audit";
import { checkProof, didOf, hashOf, prove, unproved } from "./identity";
import { agentDid, inspectDelegation, principalDid } from "./delegation";

function draftBody(
  d: Pick<SealedDraft, "contract" | "parties" | "gate" | "transcript">
) {
  return {
    contract: d.contract,
    parties: d.parties,
    gate: d.gate,
    transcript: d.transcript,
  };
}

function executedBody(e: Omit<Envelope, "seal" | "events">) {
  return e;
}

function makeSeal(
  stage: Seal["stage"],
  envelopeId: string,
  contractHash: string,
  head: string,
  body: unknown
): Seal {
  const payload: Omit<Seal, "proof"> = {
    type: "SmartSignSeal/v1",
    envelopeId,
    stage,
    contractHash,
    head,
    bodyHash: hashOf(body),
    sealedAt: new Date().toISOString(),
  };
  return { ...payload, proof: prove("notary", payload) };
}

export function sealDraft(d: Omit<SealedDraft, "seal">): SealedDraft {
  const head = d.events[d.events.length - 1].hash;
  return {
    ...d,
    seal: makeSeal("draft", d.envelopeId, d.contractHash, head, draftBody(d)),
  };
}

/**
 * Confirms a draft came out of a real negotiation on this server and has not
 * been touched since. Returns a reason when it has.
 */
export function checkDraft(d: SealedDraft | undefined): string | null {
  if (!d || !d.seal || !d.contract || !Array.isArray(d.events)) {
    return "No sealed draft was supplied.";
  }
  if (d.seal.proof?.verificationMethod !== didOf("notary")) {
    return "The draft was not sealed by this SmartSign instance.";
  }
  if (!checkProof(unproved(d.seal), d.seal.proof)) {
    return "The draft seal signature is invalid.";
  }
  if (d.seal.stage !== "draft" || d.seal.envelopeId !== d.envelopeId) {
    return "The seal does not belong to this draft.";
  }
  if (hashOf(d.contract) !== d.contractHash || d.seal.contractHash !== d.contractHash) {
    return "The contract was altered after the agents agreed to it.";
  }
  if (hashOf(draftBody(d)) !== d.seal.bodyHash) {
    return "The parties, delegations, or governance decision were altered.";
  }
  const chain = verifyChain(d.events);
  if (!chain.ok || chain.head !== d.seal.head) {
    return "The audit trail was altered.";
  }
  return null;
}

export function sealEnvelope(e: Omit<Envelope, "seal">): Envelope {
  const { events, ...body } = e;
  const head = events[events.length - 1].hash;
  return {
    ...e,
    seal: makeSeal("executed", e.id, e.contractHash, head, executedBody(body)),
  };
}

// ---- independent verification ---------------------------------------------------

const short = (s: string | undefined, n = 22) =>
  !s ? "—" : s.length > n ? `${s.slice(0, n)}…` : s;

function isRecord(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

export function verifyEnvelope(input: unknown): VerifyReport {
  const checks: VerifyCheck[] = [];
  const add = (
    group: VerifyCheck["group"],
    id: string,
    label: string,
    ok: boolean,
    detail: string
  ) => checks.push({ id, group, label, ok, detail });
  const done = (envelopeId: string | null): VerifyReport => ({
    ok: checks.length > 0 && checks.every((c) => c.ok),
    envelopeId,
    checks,
    verifiedAt: new Date().toISOString(),
  });

  if (
    !isRecord(input) ||
    !isRecord(input.contract) ||
    !isRecord(input.seal) ||
    !Array.isArray(input.events) ||
    !Array.isArray(input.parties) ||
    !Array.isArray(input.signatures)
  ) {
    add("integrity", "shape", "File format", false, "This is not a SmartSign contract file.");
    return done(null);
  }
  const e = input as unknown as Envelope;
  const tcv = Number(e.contract.economics?.tcv);

  // -- integrity
  const contractHash = hashOf(e.contract);
  add(
    "integrity",
    "contract-hash",
    "The contract has not been changed",
    contractHash === e.contractHash,
    contractHash === e.contractHash
      ? `Fingerprint ${short(contractHash, 24)}`
      : "The contract text or terms differ from what was signed."
  );

  const chain = verifyChain(e.events);
  add(
    "integrity",
    "audit-chain",
    "The record of steps is complete",
    chain.ok,
    chain.ok
      ? `${e.events.length} entries, each linked to the one before`
      : `Entry ${chain.brokenAt} was changed, removed, or moved.`
  );

  const { events: _events, seal, ...body } = e;
  void _events;
  const sealSigOk = checkProof(unproved(seal), seal.proof);
  const sealBinds =
    seal.stage === "executed" &&
    seal.envelopeId === e.id &&
    seal.contractHash === e.contractHash &&
    seal.head === chain.head &&
    seal.bodyHash === hashOf(body);
  add(
    "integrity",
    "seal",
    "SmartSign's seal matches this file",
    sealSigOk && sealBinds,
    !sealSigOk
      ? "The seal's signature is not valid."
      : !sealBinds
        ? "The seal is real, but it was made for different contents."
        : `Sealed ${seal.sealedAt} by ${short(seal.proof.verificationMethod, 28)}`
  );

  const notaryKnown = seal.proof?.verificationMethod === didOf("notary");
  add(
    "identity",
    "notary-known",
    "The seal was made by this SmartSign service",
    notaryKnown,
    notaryKnown
      ? "It carries this service's own key."
      : "It was made with a key this service does not recognize. Anyone can seal a file with their own key."
  );

  const roles = (e.parties as EnvelopeParty[]).map((p) => p?.party).sort().join(",");
  add(
    "identity",
    "parties",
    "Exactly one buyer and one vendor",
    roles === "buyer,vendor",
    roles === "buyer,vendor"
      ? "Both parties are present."
      : "The envelope does not have exactly one buyer and one vendor."
  );

  // -- identity + authority, per party
  for (const p of e.parties as EnvelopeParty[]) {
    if (!p || (p.party !== "buyer" && p.party !== "vendor")) continue;
    const who = `${p.agentName} (${p.org})`;
    const d = p.delegation;

    const agentKnown = p.agentDid === agentDid(p.party);
    const principalKnown = d?.issuer?.did === principalDid(p.party);
    add(
      "identity",
      `registry-${p.party}`,
      `${p.agentName} is the agent ${p.org} registered`,
      agentKnown && principalKnown,
      !agentKnown
        ? "The agent that signed is not the one registered for this company."
        : !principalKnown
          ? "The authorization came from someone who is not registered for this company."
          : "The agent and the person who authorized it are both on record."
    );
    const sig = e.signatures.find((s) => s.party === p.party);

    const sigOk =
      !!sig &&
      sig.signerDid === p.agentDid &&
      sig.payload?.signer === p.agentDid &&
      checkProof(sig.payload, {
        alg: "Ed25519",
        verificationMethod: sig.signerDid,
        signature: sig.signature,
      });
    const sigBinds =
      !!sig &&
      sig.payload?.contractHash === e.contractHash &&
      sig.payload?.envelopeId === e.id &&
      sig.payload?.delegationId === d?.id;
    add(
      "identity",
      `signature-${p.party}`,
      `${who} signed this contract`,
      sigOk && sigBinds,
      !sig
        ? "No signature from this party."
        : !sigOk
          ? "The signature does not match the agent's ID."
          : !sigBinds
            ? "The signature is valid but was made over a different contract or envelope."
            : `Ed25519 by ${short(p.agentDid, 30)}`
    );

    if (!d) {
      add("authority", `delegation-${p.party}`, `${who} was authorized to sign`, false, "No authorization is attached.");
      continue;
    }
    const at = sig?.signedAt ?? seal.sealedAt;
    const insp = inspectDelegation(d, at, tcv);
    const subjectOk = d.agent?.did === p.agentDid && sig?.payload?.onBehalfOf === d.issuer?.did;
    const delegOk = insp.signatureValid && insp.issuerMatchesProof && subjectOk;
    add(
      "authority",
      `delegation-${p.party}`,
      `${d.issuer?.title ?? "Someone"} at ${p.org} authorized ${p.agentName}`,
      delegOk,
      !insp.signatureValid || !insp.issuerMatchesProof
        ? "The authorization was not signed by the person it names."
        : !subjectOk
          ? "The authorization is for a different agent than the one that signed."
          : `Issued by ${short(d.issuer.did, 30)}`
    );
    const scopeOk = insp.activeAt && insp.canSign && insp.withinCommitment;
    add(
      "authority",
      `scope-${p.party}`,
      `The deal is within what ${p.agentName} may sign`,
      scopeOk,
      !insp.canSign
        ? "The authorization does not allow signing."
        : !insp.activeAt
          ? "The authorization had expired or was not yet valid when it signed."
          : !insp.withinCommitment
            ? `The deal is larger than the agent may sign: $${d.authority.maxCommitment.toLocaleString("en-US")}.`
            : `May sign up to $${d.authority.maxCommitment.toLocaleString("en-US")}; valid until ${d.expiresAt.slice(0, 16).replace("T", " ")} UTC`
    );
  }

  // -- governance: was a human co-signature required, and is it there?
  const needing = (e.parties as EnvelopeParty[]).filter((p) => {
    const t = p.delegation?.authority?.humanCosignAbove;
    return typeof t === "number" && tcv > t;
  });
  if (needing.length === 0) {
    add(
      "governance",
      "cosign",
      "No approval was needed",
      true,
      "The deal is small enough for both agents to sign on their own."
    );
  }
  for (const p of needing) {
    const a = e.approval as Approval | null;
    const ok =
      !!a &&
      a.decision === "approved" &&
      a.contractHash === e.contractHash &&
      a.envelopeId === e.id &&
      a.approver?.did === p.delegation.issuer.did &&
      a.proof?.verificationMethod === p.delegation.issuer.did &&
      checkProof(unproved(a), a.proof);
    add(
      "governance",
      `cosign-${p.party}`,
      `A person at ${p.org} approved the deal`,
      ok,
      ok
        ? `Needed for deals over $${p.delegation.authority.humanCosignAbove!.toLocaleString("en-US")}; approved by the ${a!.approver.title} at ${a!.approvedAt}`
        : `This deal is over ${p.agentName}'s own limit of $${p.delegation.authority.humanCosignAbove!.toLocaleString("en-US")}, but no valid approval is attached.`
    );
  }

  // -- negotiation: the transcript must be the one the audit trail recorded,
  // and must end with one side accepting exactly the contract's terms.
  const moves = Array.isArray(e.transcript) ? e.transcript : [];
  const logged = e.events.filter((ev) => ev.type.startsWith("negotiation."));
  const matchesTrail =
    moves.length > 0 &&
    moves.length === logged.length &&
    moves.every((mv, i) => {
      const ev = logged[i];
      return (
        ev.type === `negotiation.${mv.action}` &&
        ev.data.round === mv.round &&
        ev.data.message === mv.message &&
        hashOf(ev.data.terms) === hashOf(mv.terms)
      );
    });
  const lastMove = moves[moves.length - 1];
  const endsInAccept =
    !!lastMove &&
    lastMove.action === "accept" &&
    hashOf(lastMove.terms) === hashOf(e.contract.terms);
  add(
    "negotiation",
    "transcript",
    "The negotiation shown is the one that happened",
    matchesTrail && endsInAccept,
    !moves.length
      ? "No negotiation transcript is attached."
      : !matchesTrail
        ? "The negotiation in the file differs from the recorded steps."
        : !endsInAccept
          ? "The negotiation does not end with someone accepting these terms."
          : `${moves.length} offers. The last one accepts the terms in the contract.`
  );

  // -- settlement
  const m = e.settlement?.mandate as PaymentMandate | undefined;
  const buyer = (e.parties as EnvelopeParty[]).find((p) => p.party === "buyer");
  const mOk =
    !!m &&
    !!buyer &&
    m.payer === buyer.agentDid &&
    m.proof?.verificationMethod === buyer.agentDid &&
    checkProof(unproved(m), m.proof);
  const mBinds =
    !!m &&
    m.contractHash === e.contractHash &&
    m.envelopeId === e.id &&
    Math.abs(m.amount - e.contract.economics.firstSettlement) < 0.005;
  add(
    "settlement",
    "mandate",
    "The buyer's agent authorized the payment",
    mOk && mBinds,
    !m
      ? "No payment authorization is attached."
      : !mOk
        ? "The payment authorization's signature is not valid."
        : !mBinds
          ? "The authorization is for a different amount or contract."
          : `One-time authorization for $${m.amount.toLocaleString("en-US", { minimumFractionDigits: 2 })} (the payment itself is simulated)`
  );

  return done(typeof e.id === "string" ? e.id : null);
}

export function gateFor(
  tcv: number,
  guardrailEnabled: boolean,
  threshold: number
): GateDecision {
  return {
    decision: guardrailEnabled && tcv > threshold ? "approval_required" : "auto",
    tcv,
    threshold,
    guardrailEnabled,
  };
}
