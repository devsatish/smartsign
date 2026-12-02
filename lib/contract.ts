// Drafts a structured agreement from the agreed terms. Deterministic template
// fill — no model call — so the document is fast and reproducible.

import type { Contract, ContractClause, DealTerms } from "./types";
import { tcvOf, monthlyValueOf, usd0, usd, num } from "./format";
import { BUYER_PROFILE, VENDOR_PROFILE, DEAL } from "./scenario";

function shortId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 6).toUpperCase();
}

export function draftContract(
  terms: DealTerms,
  dids: { buyer: string; vendor: string }
): Contract {
  const now = new Date();
  const tcv = tcvOf(terms);
  const monthlyValue = monthlyValueOf(terms);
  const firstSettlement = monthlyValue;

  const effectiveDate = now.toISOString().slice(0, 10);
  const id = `AGR-${effectiveDate.replace(/-/g, "")}-${shortId()}`;

  const buyer = BUYER_PROFILE;
  const vendor = VENDOR_PROFILE;

  const recital =
    `This Inference Capacity Agreement is entered into on ${effectiveDate} ` +
    `between ${buyer.org} ("Buyer") and ${vendor.org} ("Vendor"). It was ` +
    `negotiated, agreed, and executed autonomously by the parties' software ` +
    `agents — ${buyer.agentName} for the Buyer and ${vendor.agentName} for the ` +
    `Vendor — and is settled over the Machine Payments Protocol with no human ` +
    `intervention except where the Buyer's governance policy requires it.`;

  const clauses: ContractClause[] = [
    {
      n: 1,
      heading: "Capacity & Provision",
      body:
        `Vendor shall provision and reserve ${num(terms.monthlyVolumeMTokens)}M ` +
        `tokens of managed LLM inference capacity per calendar month on ` +
        `${DEAL.product} for the exclusive use of Buyer's autonomous fleet. ` +
        `Reserved capacity does not roll over between months.`,
    },
    {
      n: 2,
      heading: "Pricing & Settlement",
      body:
        `Buyer shall pay $${num(terms.pricePerMillionTokens)} per 1M tokens, a ` +
        `committed monthly value of ${usd(monthlyValue)}. Each monthly invoice ` +
        `is issued by ${vendor.agentName} as an MPP payment request and settled ` +
        `agent-to-agent from Buyer's wallet (${buyer.walletId}) to Vendor's ` +
        `wallet (${vendor.walletId}). The first settlement of ${usd(firstSettlement)} ` +
        `is due on execution. Total committed contract value: ${usd0(tcv)}.`,
    },
    {
      n: 3,
      heading: "Service Levels",
      body:
        `Vendor guarantees p99 inference latency of ${num(terms.latencySLAms)}ms ` +
        `or better and monthly uptime of ${num(terms.uptimeSLApct)}% or better. ` +
        `Each full percentage point of uptime missed, or any sustained breach ` +
        `of the latency SLA, entitles Buyer to a 10% credit against the ` +
        `following month's settlement, applied automatically by ${buyer.agentName}.`,
    },
    {
      n: 4,
      heading: "Term & Renewal",
      body:
        `This Agreement runs for ${num(terms.termMonths)} months from the ` +
        `effective date. At expiry it does not auto-renew; either agent may ` +
        `open a renewal negotiation no earlier than 30 days before expiry.`,
    },
    {
      n: 5,
      heading: "Default & Remedies",
      body:
        `A missed MPP settlement that is not cured within 72 hours constitutes ` +
        `default, upon which Vendor may suspend reserved capacity. A sustained ` +
        `SLA breach across two consecutive months entitles Buyer to terminate ` +
        `without penalty. Disputes are resolved against the signed contract ` +
        `hash recorded at execution.`,
    },
    {
      n: 6,
      heading: "Autonomous Execution & Governance",
      body:
        `Each agent signs this Agreement with its persistent Ed25519 identity ` +
        `key, under a delegation credential signed by a human principal of its ` +
        `organization. A signature is valid only while that delegation is in ` +
        `force and the Agreement is within the authority it grants. Where the ` +
        `total contract value exceeds a party's autonomous limit, execution ` +
        `and settlement are withheld until that party's principal co-signs. ` +
        `The signed envelope and its audit trail are the record of execution.`,
    },
  ];

  return {
    id,
    title: "Autonomous Inference Capacity Agreement",
    protocol: "Machine Payments Protocol (MPP) · draft v0.3",
    effectiveDate,
    buyer: {
      org: buyer.org,
      agentName: buyer.agentName,
      role: buyer.role,
      walletId: buyer.walletId,
      agentDid: dids.buyer,
    },
    vendor: {
      org: vendor.org,
      agentName: vendor.agentName,
      role: vendor.role,
      walletId: vendor.walletId,
      agentDid: dids.vendor,
    },
    recital,
    terms,
    economics: { tcv, monthlyValue, firstSettlement },
    clauses,
  };
}
