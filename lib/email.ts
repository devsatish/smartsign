// Server-only: emails the execution-record PDF via Resend.
// Requires RESEND_API_KEY (a free key from resend.com).

import { Resend } from "resend";
import type { DealRecord } from "./types";
import { usd0 } from "./format";

export interface EmailResult {
  ok: boolean;
  error?: string;
  id?: string;
}

function row(k: string, v: string): string {
  return `<tr>
    <td style="padding:7px 0;color:#6b7280;font-size:12px;white-space:nowrap;">${k}</td>
    <td style="padding:7px 0 7px 18px;color:#111827;font-size:12px;font-family:monospace;text-align:right;">${v}</td>
  </tr>`;
}

function emailHtml(rec: DealRecord): string {
  const c = rec.contract;
  return `<!doctype html><html><body style="margin:0;background:#0c0f16;padding:28px 14px;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden;">
    <tr><td style="height:5px;background:linear-gradient(90deg,#54c8ea,#5fd693,#f0a652);"></td></tr>
    <tr><td style="padding:26px 28px 6px;">
      <div style="font-size:11px;letter-spacing:1.5px;color:#2f9e63;font-weight:bold;">EXECUTION RECORD</div>
      <div style="font-size:20px;font-weight:bold;color:#111827;margin-top:8px;line-height:1.25;">${c.title}</div>
      <div style="font-size:12px;color:#6b7280;margin-top:6px;">
        Negotiated, signed, and settled autonomously by ${c.buyer.agentName} (${c.buyer.org})
        and ${c.vendor.agentName} (${c.vendor.org}).
      </div>
    </td></tr>
    <tr><td style="padding:14px 28px 4px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:1px solid #ececec;">
        ${row("Agreement", c.id)}
        ${row("Status", rec.receipt.status)}
        ${row("Total contract value", usd0(rec.agreement.tcv))}
        ${row("First settlement", usd0(rec.contract.economics.firstSettlement))}
        ${row("Signatures", `${rec.receipt.signatures} / 2 · Ed25519`)}
        ${row("Settlement tx", rec.receipt.settlementTxId)}
      </table>
    </td></tr>
    <tr><td style="padding:16px 28px 26px;">
      <div style="background:#f5f7f8;border-radius:9px;padding:13px 15px;font-size:12px;color:#374151;">
        The complete execution record — contract, both cryptographic signatures,
        the round-by-round negotiation transcript, and the MPP settlement — is
        attached as a PDF.
      </div>
      <div style="font-size:10px;color:#9aa0ad;margin-top:14px;">
        Sent by SmartSign · an autonomous agreement &amp; settlement demo.
      </div>
    </td></tr>
  </table>
  </body></html>`;
}

export async function emailExecutionRecord(
  to: string,
  pdf: Buffer,
  rec: DealRecord
): Promise<EmailResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    return {
      ok: false,
      error:
        "Email is not configured. Add RESEND_API_KEY to .env.local (a free key from resend.com) and restart the dev server.",
    };
  }

  const resend = new Resend(key);
  const filename = `${rec.contract.id}-execution-record.pdf`;

  try {
    const { data, error } = await resend.emails.send({
      from: "SmartSign <onboarding@resend.dev>",
      to: [to],
      subject: `Executed agreement ${rec.contract.id} — ${rec.contract.title}`,
      html: emailHtml(rec),
      attachments: [{ filename, content: pdf }],
    });
    if (error) {
      return { ok: false, error: error.message || "Resend rejected the request." };
    }
    return { ok: true, id: data?.id };
  } catch (e) {
    return {
      ok: false,
      error: e instanceof Error ? e.message : "The email could not be sent.",
    };
  }
}
