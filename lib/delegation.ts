// Server-only: delegation credentials — a human principal's signed grant of
// authority to an agent.
//
// The split matters. A counterparty has to know the agent is *allowed* to
// sign, and up to how much, or its signature is worthless. But it must never
// learn the agent's negotiating limits. So the credential publishes the
// authority (actions, commitment ceiling, co-sign threshold, expiry) and binds
// the private limits with a salted hash: provable later, invisible now.

import type { Bounds, Delegation, Party } from "./types";
import {
  checkProof,
  didOf,
  hashOf,
  prove,
  saltFor,
  shortId,
  unproved,
  type KeyId,
} from "./identity";
import {
  AGENT_SLUG,
  DEAL,
  PRINCIPAL_TITLE,
  profileFor,
} from "./scenario";

const AGENT_KEY: Record<Party, KeyId> = {
  buyer: "agent:atlas",
  vendor: "agent:nimbus",
};
const PRINCIPAL_KEY: Record<Party, KeyId> = {
  buyer: "principal:meridian",
  vendor: "principal:cirrus",
};

export function agentKey(party: Party): KeyId {
  return AGENT_KEY[party];
}
export function principalKey(party: Party): KeyId {
  return PRINCIPAL_KEY[party];
}
export function agentDid(party: Party): string {
  return didOf(AGENT_KEY[party]);
}
export function principalDid(party: Party): string {
  return didOf(PRINCIPAL_KEY[party]);
}

/** The public ceiling on what an agent may commit its principal to. Rounded
 *  well clear of the private limit so it does not leak the real ceiling. */
function commitmentCeiling(party: Party, bounds: Bounds): number {
  if (party === "vendor") return 2_000_000;
  const privateMax = bounds.tcv?.max ?? 185_000;
  return Math.max(250_000, Math.ceil((privateMax * 1.35) / 50_000) * 50_000);
}

export function constraintsCommitment(id: string, bounds: Bounds): string {
  return hashOf({ salt: saltFor(`delegation:${id}`), bounds });
}

export function issueDelegation(
  party: Party,
  bounds: Bounds,
  opts: { origin: string; humanCosignAbove: number | null }
): Delegation {
  const profile = profileFor(party);
  const id = shortId("dlg");
  const now = Date.now();
  const body: Omit<Delegation, "proof"> = {
    type: "SmartSignDelegation/v1",
    id,
    issuer: {
      did: principalDid(party),
      org: profile.org,
      title: PRINCIPAL_TITLE[party],
    },
    agent: {
      did: agentDid(party),
      name: profile.agentName,
      org: profile.org,
      a2a: `${opts.origin}/a2a/${AGENT_SLUG[party]}`,
    },
    authority: {
      actions: ["negotiate", "sign", "settle"],
      subject: DEAL.subject,
      maxCommitment: commitmentCeiling(party, bounds),
      humanCosignAbove: opts.humanCosignAbove,
    },
    constraintsCommitment: constraintsCommitment(id, bounds),
    issuedAt: new Date(now).toISOString(),
    expiresAt: new Date(now + 24 * 60 * 60 * 1000).toISOString(),
  };
  return { ...body, proof: prove(PRINCIPAL_KEY[party], body) };
}

export interface DelegationCheck {
  signatureValid: boolean;
  issuerMatchesProof: boolean;
  activeAt: boolean;
  canSign: boolean;
  withinCommitment: boolean;
}

/** Everything a counterparty can check about a delegation from public data. */
export function inspectDelegation(
  d: Delegation,
  at: string,
  tcv: number
): DelegationCheck {
  const t = Date.parse(at);
  return {
    signatureValid: checkProof(unproved(d), d.proof),
    issuerMatchesProof: d.proof?.verificationMethod === d.issuer?.did,
    activeAt: t >= Date.parse(d.issuedAt) - 1000 && t <= Date.parse(d.expiresAt),
    canSign: Array.isArray(d.authority?.actions) && d.authority.actions.includes("sign"),
    withinCommitment: tcv <= d.authority?.maxCommitment,
  };
}
