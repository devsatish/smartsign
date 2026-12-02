// Server-only: persistent Ed25519 identities for agents, their human
// principals, and the SmartSign notary.
//
// Keys are derived deterministically from one server secret, so an identity
// survives across stateless serverless requests without a database: ATLAS has
// the same key — and therefore the same DID — on every run. Each identity is a
// did:key, which is self-certifying: the public key is encoded in the DID, so
// a verifier needs nothing from us to check a signature.

import {
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  hkdfSync,
  sign as cryptoSign,
  verify as cryptoVerify,
  type KeyObject,
} from "node:crypto";
import type { Proof } from "./types";

const DEMO_SEED = "smartsign demo seed - not for production";
const SEED = process.env.SMARTSIGN_KEY_SEED || DEMO_SEED;
/** True when no secret is configured and the public demo seed is in use. */
export const usingDemoSeed = SEED === DEMO_SEED;

export type KeyId =
  | "agent:atlas"
  | "agent:nimbus"
  | "principal:meridian"
  | "principal:cirrus"
  | "notary";

const PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
/** Multicodec prefix for an Ed25519 public key. */
const ED25519_MULTICODEC = Buffer.from([0xed, 0x01]);

const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function base58Encode(bytes: Buffer): string {
  let n = BigInt("0x" + (bytes.toString("hex") || "0"));
  let out = "";
  while (n > BigInt(0)) {
    out = B58[Number(n % BigInt(58))] + out;
    n /= BigInt(58);
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = "1" + out;
  }
  return out;
}

function base58Decode(text: string): Buffer {
  let n = BigInt(0);
  for (const ch of text) {
    const i = B58.indexOf(ch);
    if (i < 0) throw new Error("invalid base58");
    n = n * BigInt(58) + BigInt(i);
  }
  let hex = n.toString(16);
  if (hex.length % 2) hex = "0" + hex;
  let zeros = 0;
  for (const ch of text) {
    if (ch !== "1") break;
    zeros++;
  }
  return Buffer.concat([Buffer.alloc(zeros), Buffer.from(hex, "hex")]);
}

interface Identity {
  privateKey: KeyObject;
  publicKey: KeyObject;
  did: string;
}

const cache = new Map<KeyId, Identity>();

function identity(id: KeyId): Identity {
  let found = cache.get(id);
  if (!found) {
    const seed = Buffer.from(
      hkdfSync("sha256", SEED, "smartsign/identity/v1", id, 32)
    );
    const privateKey = createPrivateKey({
      key: Buffer.concat([PKCS8_PREFIX, seed]),
      format: "der",
      type: "pkcs8",
    });
    const publicKey = createPublicKey(privateKey);
    const raw = (
      publicKey.export({ type: "spki", format: "der" }) as Buffer
    ).subarray(-32);
    const did =
      "did:key:z" + base58Encode(Buffer.concat([ED25519_MULTICODEC, raw]));
    found = { privateKey, publicKey, did };
    cache.set(id, found);
  }
  return found;
}

export function didOf(id: KeyId): string {
  return identity(id).did;
}

export function publicKeyOf(id: KeyId): KeyObject {
  return identity(id).publicKey;
}

/** Recover the Ed25519 public key that a did:key encodes. */
export function publicKeyFromDid(did: string): KeyObject {
  if (!did.startsWith("did:key:z")) throw new Error("not an Ed25519 did:key");
  const bytes = base58Decode(did.slice("did:key:z".length));
  if (bytes.length !== 34 || !bytes.subarray(0, 2).equals(ED25519_MULTICODEC)) {
    throw new Error("not an Ed25519 did:key");
  }
  return createPublicKey({
    key: Buffer.concat([SPKI_PREFIX, bytes.subarray(2)]),
    format: "der",
    type: "spki",
  });
}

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

/** Deterministic JSON with sorted keys, so hashes and signatures are stable. */
export function canonicalize(obj: unknown): string {
  return JSON.stringify(sortValue(obj));
}

export function sha256Hex(input: string | Buffer): string {
  return createHash("sha256").update(input).digest("hex");
}

export function hashOf(obj: unknown): string {
  return sha256Hex(canonicalize(obj));
}

/** A per-object secret salt, derivable again later without storing anything. */
export function saltFor(label: string): string {
  return createHmac("sha256", SEED).update(label).digest("hex");
}

/** Sign the canonical JSON of `payload` as the given identity. */
export function prove(id: KeyId, payload: unknown): Proof {
  const me = identity(id);
  const signature = cryptoSign(
    null,
    Buffer.from(canonicalize(payload)),
    me.privateKey
  );
  return {
    alg: "Ed25519",
    verificationMethod: me.did,
    signature: signature.toString("base64"),
  };
}

/** Verify a proof using only the DID it names — no key lookup required. */
export function checkProof(payload: unknown, proof: Proof | undefined): boolean {
  try {
    if (!proof || proof.alg !== "Ed25519") return false;
    return cryptoVerify(
      null,
      Buffer.from(canonicalize(payload)),
      publicKeyFromDid(proof.verificationMethod),
      Buffer.from(proof.signature, "base64")
    );
  } catch {
    return false;
  }
}

/** Splits `{...payload, proof}` into the signed part and the proof. */
export function unproved<T extends { proof: Proof }>(
  obj: T
): Omit<T, "proof"> {
  const { proof: _proof, ...rest } = obj;
  void _proof;
  return rest;
}

export function shortId(prefix: string, len = 10): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, len)}`;
}
