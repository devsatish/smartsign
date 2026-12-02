"use client";

import { useState } from "react";
import type { Envelope } from "@/lib/types";
import { downloadEnvelope } from "@/lib/envelope-client";
import { IconDownload } from "./icons";

const SECTIONS: {
  id: string;
  label: string;
  note: string;
  pick: (e: Envelope) => unknown;
}[] = [
  {
    id: "all",
    label: "Whole file",
    note: "Everything below in one JSON document. This is what you download, send, and verify.",
    pick: (e) => e,
  },
  {
    id: "transcript",
    label: "Negotiation",
    note: "Every offer and message the agents exchanged, in order. Each agent's private note is left out, because the counterparty receives this file too.",
    pick: (e) => e.transcript,
  },
  {
    id: "contract",
    label: "Contract",
    note: "The agreed terms and clauses. Its SHA-256 hash is what both agents signed.",
    pick: (e) => ({ contractHash: e.contractHash, contract: e.contract }),
  },
  {
    id: "parties",
    label: "Delegations",
    note: "Each agent's ID and the delegation its human principal signed.",
    pick: (e) => e.parties,
  },
  {
    id: "signatures",
    label: "Signatures",
    note: "Each agent's signature, and the exact statement it signed.",
    pick: (e) => e.signatures,
  },
  {
    id: "approval",
    label: "Human co-sign",
    note: "The principal's co-signature, present when the deal was above the agent's autonomous limit.",
    pick: (e) => ({ gate: e.gate, approval: e.approval }),
  },
  {
    id: "settlement",
    label: "Payment",
    note: "The payer agent's signed single-use payment mandate. The rail itself is simulated.",
    pick: (e) => e.settlement,
  },
  {
    id: "events",
    label: "Audit trail",
    note: "Every step, each entry carrying the hash of the one before it.",
    pick: (e) => e.events,
  },
  {
    id: "seal",
    label: "Seal",
    note: "The notary's signature over the audit trail head and a hash of everything else.",
    pick: (e) => e.seal,
  },
];

export function EnvelopeViewer({
  envelope,
  sample,
}: {
  envelope: Envelope;
  sample: boolean;
}) {
  const [section, setSection] = useState("all");
  const [copied, setCopied] = useState(false);
  const current = SECTIONS.find((s) => s.id === section) ?? SECTIONS[0];
  const text = JSON.stringify(current.pick(envelope), null, 2);

  function copy() {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    });
  }

  return (
    <div className="stage-card">
      <div className="stage-card-head">
        <div className="stage-card-title">
          {sample ? "Sample contract file" : "The contract file"}
        </div>
        <span className="stage-card-title">
          {envelope.id} · {(JSON.stringify(envelope).length / 1024).toFixed(1)} KB
        </span>
      </div>
      <div className="verify-body">
        <div className="env-sections" role="tablist" aria-label="Envelope sections">
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              role="tab"
              aria-selected={section === s.id}
              className={`preset ${section === s.id ? "on" : ""}`}
              onClick={() => setSection(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <p className="muted small">{current.note}</p>
        <div className="codeblock env-json">
          <pre>{text}</pre>
        </div>
        <div className="verify-actions">
          <button className="btn" onClick={copy}>
            {copied
              ? "Copied"
              : section === "all"
                ? "Copy the whole file"
                : `Copy ${current.label.toLowerCase()} JSON`}
          </button>
          <button className="btn btn-ghost" onClick={() => downloadEnvelope(envelope)}>
            <IconDownload size={15} />
            Download file
          </button>
        </div>
      </div>
    </div>
  );
}
