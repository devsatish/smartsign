// Server-only: real Ed25519 signing of the contract hash.
//
// Note on the demo brief: the payment rail (lib/mpp.ts) is fully simulated as
// requested. Signatures, however, are genuine — Ed25519 keypairs, signatures,
// and verification all run through Node's built-in `node:crypto`, which needs
// no extra dependency or setup. Real signatures cost nothing here and make the
// demo hold up if an interviewer asks "is that an actual signature?".

import {
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  createHash,
} from "node:crypto";
import type { Contract, Party, SignatureRecord } from "./types";
import { profileFor } from "./scenario";

function sortValue(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortValue);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) {
      out[k] = sortValue((v as Record<string, unknown>)[k]);
    }
    return out;
  }
  return v;
}

/** Deterministic JSON with sorted keys, so the hash is stable. */
export function canonicalize(obj: unknown): string {
  return JSON.stringify(sortValue(obj));
}

/** SHA-256 of the canonicalized contract, as lowercase hex. */
export function hashContract(contract: Contract): string {
  return createHash("sha256").update(canonicalize(contract)).digest("hex");
}

/**
 * Generates a fresh Ed25519 keypair for the given party, signs the contract
 * hash, and verifies the signature before returning the record.
 */
export function signAs(party: Party, contractHash: string): SignatureRecord {
  const profile = profileFor(party);
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");

  const message = Buffer.from(contractHash, "hex");
  // Ed25519 signs the message directly — the algorithm argument must be null.
  const signature = cryptoSign(null, message, privateKey);
  const verified = cryptoVerify(null, message, publicKey, signature);

  const publicKeyPem = publicKey.export({
    type: "spki",
    format: "pem",
  }) as string;
  const publicKeyDer = publicKey.export({
    type: "spki",
    format: "der",
  }) as Buffer;
  const publicKeyFingerprint = createHash("sha256")
    .update(publicKeyDer)
    .digest("hex");

  return {
    party,
    signerOrg: profile.org,
    signerAgent: profile.agentName,
    algorithm: "Ed25519",
    publicKeyPem: publicKeyPem.trim(),
    publicKeyFingerprint,
    contractHash,
    signature: signature.toString("base64"),
    signedAt: new Date().toISOString(),
    verified,
  };
}
