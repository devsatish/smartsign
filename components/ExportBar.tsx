import { useState } from "react";
import type { DealRecord } from "@/lib/types";
import { IconDownload, IconMail, IconCheck, IconX } from "./icons";

export function ExportBar({ record }: { record: DealRecord }) {
  const [email, setEmail] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; msg: string } | null>(
    null
  );

  const busy = downloading || emailing;
  const filename = `${record.contract.id}-execution-record.pdf`;

  async function download() {
    setDownloading(true);
    setResult(null);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ record, mode: "download" }),
      });
      if (!res.ok) throw new Error("export failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setResult({ ok: true, msg: `Downloaded ${filename}` });
    } catch {
      setResult({ ok: false, msg: "Could not generate the PDF." });
    } finally {
      setDownloading(false);
    }
  }

  async function sendEmail() {
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())) {
      setResult({ ok: false, msg: "Enter a valid email address." });
      return;
    }
    setEmailing(true);
    setResult(null);
    try {
      const res = await fetch("/api/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ record, mode: "email", email: email.trim() }),
      });
      const data = (await res.json()) as { ok: boolean; error?: string };
      if (data.ok) {
        setResult({ ok: true, msg: `Execution record emailed to ${email.trim()}` });
      } else {
        setResult({ ok: false, msg: data.error || "The email could not be sent." });
      }
    } catch {
      setResult({ ok: false, msg: "The email request failed." });
    } finally {
      setEmailing(false);
    }
  }

  return (
    <div className="export-bar">
      <div className="export-label">Export this execution record</div>
      <div className="export-row">
        <button
          className="btn export-dl"
          onClick={download}
          disabled={busy}
        >
          {downloading ? (
            <span className="btn-pulse" />
          ) : (
            <IconDownload size={15} />
          )}
          {downloading ? "Generating…" : "Download signed PDF"}
        </button>
        <div className="export-mail">
          <span className="export-mail-icon">
            <IconMail size={14} />
          </span>
          <input
            type="email"
            placeholder="you@company.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
            aria-label="Email address for the execution record"
          />
          <button
            className="btn export-send"
            onClick={sendEmail}
            disabled={busy}
          >
            {emailing ? "Sending…" : "Email it"}
          </button>
        </div>
      </div>
      {result && (
        <div className={`export-result ${result.ok ? "ok" : "err"}`}>
          {result.ok ? <IconCheck size={13} /> : <IconX size={13} />}
          <span>{result.msg}</span>
        </div>
      )}
      <div className="export-hint">
        The PDF carries the contract, both Ed25519 signatures, the full
        negotiation transcript, and the MPP settlement. Emailing needs a free
        Resend API key; its test sender delivers to your own Resend account
        email.
      </div>
    </div>
  );
}
