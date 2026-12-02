// Server-only: real Ed25519 signing of the agreement by each agent.
//
// An agent signs with its persistent identity key, and it signs a structured
// statement — not a bare hash — that names the envelope, the contract hash,
// the party it acts for, and the delegation it is acting under. A signature
// therefore answers three questions at once: what was signed, by whom, and on
// whose authority. The payment rail (lib/mpp.ts) remains simulated.

import { verify as cryptoVerify } from "node:crypto";
import type {
  Contract,
  Delegation,
  Party,
  SignaturePayload,
  SignatureRecord,
} from "./types";
import { profileFor } from "./scenario";
import { canonicalize, hashOf, prove, publicKeyOf, sha256Hex } from "./identity";
import { agentDid, agentKey } from "./delegation";

export { canonicalize };

/** SHA-256 of the canonicalized contract, as lowercase hex. */
export function hashContract(contract: Contract): string {
  return hashOf(contract);
}

export function signAs(
  party: Party,
  envelopeId: string,
  contractHash: string,
  delegation: Delegation
): SignatureRecord {
  const profile = profileFor(party);
  const publicKey = publicKeyOf(agentKey(party));

  const payload: SignaturePayload = {
    type: "SmartSignSignature/v1",
    envelopeId,
    contractHash,
    signer: agentDid(party),
    onBehalfOf: delegation.issuer.did,
    delegationId: delegation.id,
    signedAt: new Date().toISOString(),
  };
  const proof = prove(agentKey(party), payload);
  const verified = cryptoVerify(
    null,
    Buffer.from(canonicalize(payload)),
    publicKey,
    Buffer.from(proof.signature, "base64")
  );

  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }) as string;
  const publicKeyDer = publicKey.export({ type: "spki", format: "der" }) as Buffer;

  return {
    party,
    signerOrg: profile.org,
    signerAgent: profile.agentName,
    algorithm: "Ed25519",
    publicKeyPem: publicKeyPem.trim(),
    publicKeyFingerprint: sha256Hex(publicKeyDer),
    contractHash,
    signature: proof.signature,
    signedAt: payload.signedAt,
    verified,
    signerDid: payload.signer,
    delegationId: delegation.id,
    payload,
  };
}
