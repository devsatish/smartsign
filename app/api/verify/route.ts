// Verification of an agreement envelope. Stateless: the signatures are checked
// from the envelope itself, and the identities against this instance's keys.

import { verifyEnvelope } from "@/lib/envelope";
import { didOf, usingDemoSeed } from "@/lib/identity";
import { CORS, json } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

export function GET() {
  return json({
    service: "SmartSign envelope verification",
    usage: "POST { envelope } to verify an agreement envelope.",
    notaryDid: didOf("notary"),
    demoKeys: usingDemoSeed,
  });
}

export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { envelope?: unknown } | null;
  const envelope = body && "envelope" in body ? body.envelope : body;
  const report = verifyEnvelope(envelope);
  const sealer = (envelope as { seal?: { proof?: { verificationMethod?: string } } } | null)
    ?.seal?.proof?.verificationMethod;
  return json({
    ...report,
    notary: {
      did: sealer ?? null,
      isThisInstance: sealer === didOf("notary"),
    },
  });
}
