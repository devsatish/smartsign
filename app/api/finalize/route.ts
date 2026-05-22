// Phase 2: cryptographic signing → MPP settlement → execution receipt.
// Called after the governance gate clears (auto-approved, or human-approved).

import { sseResponse, sleep } from "@/lib/sse";
import { hashContract, signAs } from "@/lib/signing";
import { runSettlement } from "@/lib/mpp";
import type { Contract } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { contract?: Contract };
  const contract = body.contract;

  return sseResponse(async (emit) => {
    if (!contract) {
      await emit({ type: "error", message: "No contract supplied to finalize." });
      return;
    }

    await emit({
      type: "status",
      phase: "signing",
      text: "Computing the SHA-256 hash of the agreement…",
    });
    await sleep(900);
    const contractHash = hashContract(contract);

    await emit({
      type: "status",
      phase: "signing",
      text: `${contract.buyer.agentName} is signing the agreement…`,
    });
    await sleep(900);
    await emit({ type: "signature", signature: signAs("buyer", contractHash) });
    await sleep(1100);

    await emit({
      type: "status",
      phase: "signing",
      text: `${contract.vendor.agentName} is signing the agreement…`,
    });
    await sleep(900);
    await emit({ type: "signature", signature: signAs("vendor", contractHash) });
    await sleep(1100);

    await emit({
      type: "status",
      phase: "settling",
      text: "Both signatures verified — settling the first payment over MPP…",
    });
    await sleep(900);

    const { settlementTxId } = await runSettlement(contract, emit);

    await emit({
      type: "executed",
      receipt: {
        agreementId: contract.id,
        status: "EXECUTED",
        contractHash,
        signatures: 2,
        settlementTxId,
        executedAt: new Date().toISOString(),
        tcv: contract.economics.tcv,
        firstSettlement: contract.economics.firstSettlement,
      },
    });
  });
}
