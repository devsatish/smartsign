// A sample executed envelope, built on request with this instance's keys.
// The negotiation in it is scripted (no model call); every signature is real.

import { buildSampleEnvelope } from "@/lib/sample";
import { json, originOf } from "@/lib/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return json(buildSampleEnvelope(originOf(req)));
}
