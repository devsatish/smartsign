// Shared types for the autonomous agreement + settlement demo.
// Safe to import from both client and server (types only, no runtime deps).

export type Party = "buyer" | "vendor";

/** The negotiable terms of a machine-to-machine API capacity deal. */
export interface DealTerms {
  /** USD charged per 1,000,000 inference tokens. */
  pricePerMillionTokens: number;
  /** Committed capacity, in millions of tokens per month. */
  monthlyVolumeMTokens: number;
  /** Guaranteed p99 latency service level, in milliseconds. */
  latencySLAms: number;
  /** Guaranteed uptime, as a percentage. */
  uptimeSLApct: number;
  /** Contract length in months. */
  termMonths: number;
}

export type AgentAction = "open" | "counter" | "accept" | "walk";

/** One agent's turn in the negotiation. */
export interface AgentMove {
  round: number;
  party: Party;
  action: AgentAction;
  /** Terms on the table after this move (a proposal, or the accepted offer). */
  terms: DealTerms;
  /** What the agent communicates to the counterparty. */
  message: string;
  /** The agent's private strategic reasoning (visible to the demo audience only). */
  reasoning: string;
}

/** A move as the counterparty sees it — never includes the private note. */
export type PublicMove = Omit<AgentMove, "reasoning">;

export interface ContractParty {
  org: string;
  agentName: string;
  role: string;
  walletId: string;
  /** The agent's persistent identity, bound into the contract hash. */
  agentDid: string;
}

export interface ContractClause {
  n: number;
  heading: string;
  body: string;
}

/** A fully drafted agreement, generated from agreed terms. */
export interface Contract {
  id: string;
  title: string;
  protocol: string;
  effectiveDate: string;
  buyer: ContractParty;
  vendor: ContractParty;
  recital: string;
  terms: DealTerms;
  economics: {
    tcv: number;
    monthlyValue: number;
    firstSettlement: number;
  };
  clauses: ContractClause[];
}

/** A cryptographic signature applied by one agent to the contract hash. */
export interface SignatureRecord {
  party: Party;
  signerOrg: string;
  signerAgent: string;
  algorithm: "Ed25519";
  publicKeyPem: string;
  publicKeyFingerprint: string;
  contractHash: string;
  signature: string;
  signedAt: string;
  verified: boolean;
  /** Persistent, self-certifying identity of the signing agent (did:key). */
  signerDid: string;
  /** The delegation credential this signature was made under. */
  delegationId: string;
  /** The exact structured statement that was signed (canonical JSON). */
  payload: SignaturePayload;
}

// ---- Identity, delegation, audit, envelope ---------------------------------

/** A term (or the derived total contract value) that a limit can apply to. */
export type BoundKey = keyof DealTerms | "tcv";

/** Hard limits an agent may never cross. Enforced in code, not just prompted. */
export type Bounds = Partial<Record<BoundKey, { min?: number; max?: number }>>;

/** The run configuration the human principals control from the console. */
export interface ScenarioConfig {
  buyer: Bounds;
  vendor: Bounds;
}

export interface PolicyViolation {
  key: BoundKey;
  side: "min" | "max";
  limit: number;
  value: number;
  text: string;
}

/** A move the policy engine refused to let an agent send. */
export interface PolicyBlock {
  round: number;
  party: Party;
  attempted: DealTerms;
  action: AgentAction;
  violations: PolicyViolation[];
}

export interface Proof {
  alg: "Ed25519";
  /** did:key of the signer; the public key is recoverable from the DID itself. */
  verificationMethod: string;
  /** base64 signature over the canonical JSON of the object minus `proof`. */
  signature: string;
}

/**
 * A human principal's signed grant of authority to an agent. The public part
 * tells a counterparty what the agent may commit to; the private negotiating
 * limits are bound by a salted hash and never disclosed.
 */
export interface Delegation {
  type: "SmartSignDelegation/v1";
  id: string;
  issuer: { did: string; org: string; title: string };
  agent: { did: string; name: string; org: string; a2a: string };
  authority: {
    actions: ("negotiate" | "sign" | "settle")[];
    subject: string;
    /** The most this agent may commit its principal to, in USD. Public. */
    maxCommitment: number;
    /** Above this TCV a human co-signature is mandatory. null = none needed. */
    humanCosignAbove: number | null;
  };
  /** sha256 over the salted private limits — binds them without revealing them. */
  constraintsCommitment: string;
  issuedAt: string;
  expiresAt: string;
  proof: Proof;
}

export interface SignaturePayload {
  type: "SmartSignSignature/v1";
  envelopeId: string;
  contractHash: string;
  signer: string;
  onBehalfOf: string;
  delegationId: string;
  signedAt: string;
}

/** A human principal's co-signature at the governance checkpoint. */
export interface Approval {
  type: "SmartSignApproval/v1";
  envelopeId: string;
  contractHash: string;
  decision: "approved";
  tcv: number;
  threshold: number;
  approver: { did: string; org: string; title: string };
  approvedAt: string;
  proof: Proof;
}

/** The payer agent's signed, single-use authorization to settle one invoice. */
export interface PaymentMandate {
  type: "SmartSignPaymentMandate/v1";
  id: string;
  envelopeId: string;
  contractHash: string;
  invoiceId: string;
  amount: number;
  currency: "USD";
  payer: string;
  payeeWallet: string;
  singleUse: true;
  issuedAt: string;
  proof: Proof;
}

/** One entry in the tamper-evident, hash-chained audit trail. */
export interface AuditEvent {
  seq: number;
  at: string;
  type: string;
  /** did of the actor, or "smartsign" for the platform. */
  actor: string;
  summary: string;
  data: Record<string, unknown>;
  prev: string;
  hash: string;
}

export interface EnvelopeParty {
  party: Party;
  org: string;
  agentName: string;
  agentDid: string;
  delegation: Delegation;
}

export interface GateDecision {
  decision: "auto" | "approval_required";
  tcv: number;
  threshold: number;
  guardrailEnabled: boolean;
}

/** The platform's signature over a point-in-time state of the envelope. */
export interface Seal {
  type: "SmartSignSeal/v1";
  envelopeId: string;
  stage: "draft" | "executed";
  contractHash: string;
  /** Hash of the last audit event — commits to the whole trail. */
  head: string;
  /** Hash of everything else in the envelope at this stage. */
  bodyHash: string;
  sealedAt: string;
  proof: Proof;
}

/** What the negotiate phase hands to the finalize phase. Sealed, so the
 *  browser carrying it between the two requests cannot alter it. */
export interface SealedDraft {
  envelopeId: string;
  contract: Contract;
  contractHash: string;
  parties: EnvelopeParty[];
  gate: GateDecision;
  /** What the agents said to each other, in order. */
  transcript: PublicMove[];
  events: AuditEvent[];
  seal: Seal;
}

/** The portable, independently verifiable record of an executed agreement. */
export interface Envelope {
  version: "smartsign.envelope/v1";
  id: string;
  status: "EXECUTED";
  contract: Contract;
  contractHash: string;
  parties: EnvelopeParty[];
  gate: GateDecision;
  approval: Approval | null;
  signatures: SignatureRecord[];
  settlement: { mandate: PaymentMandate; txId: string; amount: number };
  /** The agents' negotiation as exchanged: every offer and message, in order.
   *  Each agent's private note is deliberately not part of the envelope. */
  transcript: PublicMove[];
  events: AuditEvent[];
  seal: Seal;
}

export interface VerifyCheck {
  id: string;
  group:
    | "integrity"
    | "identity"
    | "authority"
    | "governance"
    | "settlement"
    | "negotiation";
  label: string;
  ok: boolean;
  detail: string;
}

export interface VerifyReport {
  ok: boolean;
  envelopeId: string | null;
  checks: VerifyCheck[];
  verifiedAt: string;
}

/** One agent-to-agent exchange, as it appeared on the wire. */
export interface A2ATrace {
  round: number;
  from: string;
  to: string;
  endpoint: string;
  request: unknown;
  response: unknown;
  ms: number;
}

/** One step of the Machine Payments Protocol settlement rail. */
export interface MppStep {
  step: "invoice" | "authorization" | "settlement" | "receipt";
  title: string;
  detail: string;
  /** A short protocol-style status line, e.g. "HTTP 402 PAYMENT REQUIRED". */
  code: string;
  fields: { label: string; value: string }[];
  wallets: { buyer: number; vendor: number };
}

export interface ExecutionReceipt {
  agreementId: string;
  status: "EXECUTED";
  contractHash: string;
  signatures: number;
  settlementTxId: string;
  executedAt: string;
  tcv: number;
  firstSettlement: number;
}

/** The complete record of an executed deal — the basis for the export PDF. */
export interface DealRecord {
  contract: Contract;
  agreement: { terms: DealTerms; tcv: number; rounds: number };
  moves: AgentMove[];
  signatures: SignatureRecord[];
  mppSteps: MppStep[];
  receipt: ExecutionReceipt;
}

/** Discriminated union of everything streamed from the API routes over SSE. */
export type StreamEvent =
  | { type: "status"; phase: string; text: string }
  | { type: "move"; move: AgentMove }
  | { type: "agreement"; terms: DealTerms; tcv: number; rounds: number }
  | { type: "negotiation_failed"; reason: string; by: Party }
  | { type: "contract"; contract: Contract }
  | {
      type: "gate";
      decision: "auto" | "approval_required";
      tcv: number;
      threshold: number;
      guardrailEnabled: boolean;
    }
  | { type: "signature"; signature: SignatureRecord }
  | { type: "parties"; parties: EnvelopeParty[] }
  | { type: "policy_block"; block: PolicyBlock }
  | { type: "a2a"; trace: A2ATrace }
  | { type: "audit"; event: AuditEvent }
  | { type: "draft"; draft: SealedDraft }
  | { type: "approval"; approval: Approval }
  | { type: "envelope"; envelope: Envelope }
  | { type: "mpp"; step: MppStep }
  | { type: "executed"; receipt: ExecutionReceipt }
  | { type: "error"; message: string }
  | { type: "done" };
