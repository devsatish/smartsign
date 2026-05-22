// Builds the execution-record PDF. Either returns it for download, or emails
// it as an attachment via Resend.

import { buildExecutionPdf } from "@/lib/pdf";
import { emailExecutionRecord } from "@/lib/email";
import type { DealRecord } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isDealRecord(r: unknown): r is DealRecord {
  if (!r || typeof r !== "object") return false;
  const x = r as Record<string, unknown>;
  return (
    typeof x.contract === "object" &&
    x.contract !== null &&
    typeof x.agreement === "object" &&
    typeof x.receipt === "object" &&
    Array.isArray(x.moves) &&
    Array.isArray(x.signatures) &&
    Array.isArray(x.mppSteps)
  );
}

export async function POST(req: Request) {
  let body: { record?: unknown; mode?: string; email?: string };
  try {
    body = await req.json();
  } catch {
    body = {};
  }

  const { record, mode, email } = body;
  if (!isDealRecord(record)) {
    return Response.json(
      { ok: false, error: "Invalid or incomplete deal record." },
      { status: 400 }
    );
  }

  let pdf: Buffer;
  try {
    pdf = await buildExecutionPdf(record);
  } catch (e) {
    return Response.json(
      {
        ok: false,
        error: e instanceof Error ? e.message : "PDF generation failed.",
      },
      { status: 500 }
    );
  }

  if (mode === "email") {
    if (!email || typeof email !== "string") {
      return Response.json(
        { ok: false, error: "No email address was provided." },
        { status: 400 }
      );
    }
    const result = await emailExecutionRecord(email.trim(), pdf, record);
    return Response.json(result, { status: result.ok ? 200 : 400 });
  }

  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${record.contract.id}-execution-record.pdf"`,
      "Cache-Control": "no-store",
    },
  });
}
