// Server-only: a fully simulated Machine Payments Protocol (MPP) settlement
// rail. No real money moves — this models the agent-to-agent payment handshake.
//
// MPP here follows the shape of emerging machine-payment standards: an HTTP-402
// style payment request, a signed payment mandate from the payer agent, and an
// atomic settlement recorded to a ledger. The numbers and balances are mock.

import type {
  Contract,
  MppStep,
  PaymentMandate,
  StreamEvent,
} from "./types";
import { prove } from "./identity";
import { agentDid, agentKey } from "./delegation";
import { usd, usd0, num } from "./format";
import { BUYER_PROFILE, VENDOR_PROFILE } from "./scenario";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function rid(prefix: string, len = 8): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, len)}`;
}

function txHash(): string {
  return (
    "0x" + crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "").slice(0, 8)
  );
}

function addMonths(iso: string, months: number): string {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCMonth(d.getUTCMonth() + months);
  return d.toISOString().slice(0, 10);
}

/**
 * The mandate is the one real artifact on this simulated rail: the payer agent
 * signs a single-use authorization bound to one invoice and one contract.
 */
export function signMandate(
  contract: Contract,
  ids: {
    mandateId: string;
    invoiceId: string;
    envelopeId: string;
    contractHash: string;
  }
): PaymentMandate {
  const body: Omit<PaymentMandate, "proof"> = {
    type: "SmartSignPaymentMandate/v1",
    id: ids.mandateId,
    envelopeId: ids.envelopeId,
    contractHash: ids.contractHash,
    invoiceId: ids.invoiceId,
    amount: contract.economics.firstSettlement,
    currency: "USD",
    payer: agentDid("buyer"),
    payeeWallet: contract.vendor.walletId,
    singleUse: true,
    issuedAt: new Date().toISOString(),
  };
  return { ...body, proof: prove(agentKey("buyer"), body) };
}

export interface SettlementResult {
  settlementTxId: string;
  mandate: PaymentMandate;
}

type Audit = (
  type: string,
  actor: string,
  summary: string,
  data?: Record<string, unknown>
) => Promise<void>;

/**
 * Runs the four-step MPP settlement and streams each step. Returns the
 * settlement transaction id for the final execution receipt.
 */
export async function runSettlement(
  contract: Contract,
  emit: (e: StreamEvent) => Promise<void>,
  ctx: { envelopeId: string; contractHash: string; audit: Audit }
): Promise<SettlementResult> {
  const amount = contract.economics.firstSettlement;
  const buyerStart = BUYER_PROFILE.walletStart;
  const vendorStart = VENDOR_PROFILE.walletStart;

  const invoiceId = rid("mpp_inv");
  const mandateId = rid("mpp_mdt");
  const txId = rid("mpp_txn");
  const receiptId = rid("mpp_rcpt");
  const hash = txHash();

  // Step 1 — Vendor's agent issues the payment request.
  const invoice: MppStep = {
    step: "invoice",
    title: "Payment request issued",
    detail:
      `${contract.vendor.agentName} issues the first settlement request to ` +
      `${contract.buyer.agentName} for the month-1 reserved capacity.`,
    code: "HTTP 402 · PAYMENT REQUIRED",
    fields: [
      { label: "Invoice", value: invoiceId },
      { label: "Amount due", value: usd(amount) },
      { label: "Payee", value: `${contract.vendor.org} · ${contract.vendor.walletId}` },
      { label: "Memo", value: `Month 1 of ${num(contract.terms.termMonths)} · ${contract.id}` },
      { label: "Settlement window", value: "on execution" },
    ],
    wallets: { buyer: buyerStart, vendor: vendorStart },
  };
  await emit({ type: "mpp", step: invoice });
  await ctx.audit(
    "payment.requested",
    agentDid("vendor"),
    `${contract.vendor.agentName} requested the first settlement`,
    { invoiceId, amount }
  );
  await sleep(1100);

  const mandate = signMandate(contract, {
    mandateId,
    invoiceId,
    envelopeId: ctx.envelopeId,
    contractHash: ctx.contractHash,
  });

  // Step 2 — Buyer's agent checks policy and signs a payment mandate.
  const authorization: MppStep = {
    step: "authorization",
    title: "Payment mandate authorized",
    detail:
      `${contract.buyer.agentName} verifies the request against the signed ` +
      `contract, checks it against its own spending policy, and signs a ` +
      `single-use payment mandate.`,
    code: "MPP · PAYMENT MANDATE SIGNED",
    fields: [
      { label: "Mandate", value: mandateId },
      { label: "Authorizes", value: `${usd(amount)} → ${invoiceId}` },
      { label: "Payer", value: `${contract.buyer.org} · ${contract.buyer.walletId}` },
      { label: "Policy check", value: "PASS · within agent spend authority" },
      { label: "Scope", value: "single settlement · non-reusable" },
      { label: "Signature", value: `Ed25519 · ${mandate.proof.signature.slice(0, 28)}…` },
    ],
    wallets: { buyer: buyerStart, vendor: vendorStart },
  };
  await emit({ type: "mpp", step: authorization });
  await ctx.audit(
    "payment.authorized",
    agentDid("buyer"),
    `${contract.buyer.agentName} signed a single-use payment mandate`,
    { mandateId, invoiceId, amount }
  );
  await sleep(1100);

  // Step 3 — The rail settles atomically.
  const buyerAfter = buyerStart - amount;
  const vendorAfter = vendorStart + amount;
  const settlement: MppStep = {
    step: "settlement",
    title: "Settled on the MPP rail",
    detail:
      `The rail atomically debits ${contract.buyer.agentName} and credits ` +
      `${contract.vendor.agentName}. The transfer is recorded to the ledger.`,
    code: "MPP · SETTLED",
    fields: [
      { label: "Transaction", value: txId },
      { label: "Ledger hash", value: hash },
      { label: "From", value: contract.buyer.walletId },
      { label: "To", value: contract.vendor.walletId },
      { label: "Amount", value: usd(amount) },
      { label: "Status", value: "CONFIRMED · finality 1/1" },
    ],
    wallets: { buyer: buyerAfter, vendor: vendorAfter },
  };
  await emit({ type: "mpp", step: settlement });
  await ctx.audit("payment.settled", "smartsign", "First payment settled (simulated rail)", {
    txId,
    amount,
  });
  await sleep(1100);

  // Step 4 — Receipt + forward schedule.
  const nextDate = addMonths(contract.effectiveDate, 1);
  const receipt: MppStep = {
    step: "receipt",
    title: "Receipt issued",
    detail:
      `Both agents hold a settlement receipt. The remaining monthly ` +
      `settlements are scheduled to run autonomously over the contract term.`,
    code: "MPP · RECEIPT ISSUED",
    fields: [
      { label: "Receipt", value: receiptId },
      { label: "Settled", value: `${usd(amount)} · ${txId}` },
      { label: `${contract.buyer.org} balance`, value: usd0(buyerAfter) },
      { label: `${contract.vendor.org} balance`, value: usd0(vendorAfter) },
      { label: "Next settlement", value: `${nextDate} · ${usd(amount)}` },
      {
        label: "Schedule",
        value: `${num(contract.terms.termMonths - 1)} further settlements · autonomous`,
      },
    ],
    wallets: { buyer: buyerAfter, vendor: vendorAfter },
  };
  await emit({ type: "mpp", step: receipt });
  await sleep(700);

  return { settlementTxId: txId, mandate };
}
