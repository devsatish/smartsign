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

export interface ContractParty {
  org: string;
  agentName: string;
  role: string;
  walletId: string;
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
  | { type: "mpp"; step: MppStep }
  | { type: "executed"; receipt: ExecutionReceipt }
  | { type: "error"; message: string }
  | { type: "done" };
