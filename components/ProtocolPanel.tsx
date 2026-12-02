"use client";

import { useState } from "react";
import type { A2ATrace } from "@/lib/types";
import type { Directory } from "@/lib/directory";
import { shortDid } from "@/lib/directory";

function Code({ children }: { children: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="codeblock">
      <button
        className="code-copy"
        onClick={() => {
          navigator.clipboard?.writeText(children).then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1400);
          });
        }}
      >
        {copied ? "Copied" : "Copy"}
      </button>
      <pre>{children}</pre>
    </div>
  );
}

export function ProtocolPanel({
  directory,
  traces,
}: {
  directory: Directory | null;
  traces: A2ATrace[];
}) {
  const [open, setOpen] = useState<number | null>(null);
  const origin = directory ? directory.mcp.endpoint.replace(/\/mcp$/, "") : "";

  return (
    <>
      <div className="stage-card">
        <div className="stage-card-head">
          <div className="stage-card-title">Talk to the agents (A2A)</div>
          <span className="stage-card-title">
            A2A {directory?.a2aVersion ?? "1.0"}
          </span>
        </div>
        <div className="proto-body">
          <p className="muted">
            Each agent has its own A2A endpoint and agent card. The negotiation
            on the Deal tab is a series of <code>SendMessage</code> calls
            between them, and your own agent can make the same calls.
          </p>
          <div className="proto-agents">
            {(directory?.agents ?? []).map((a) => (
              <div className="proto-agent" key={a.agent}>
                <b>{a.name}</b>
                <span>
                  {a.role}, {a.organization}
                </span>
                <code title={a.did}>{shortDid(a.did)}</code>
                <a href={a.a2a.card} target="_blank" rel="noreferrer">
                  Agent card ↗
                </a>
                <code className="endpoint">POST {a.a2a.endpoint.replace(origin, "")}</code>
              </div>
            ))}
          </div>

          <div className="proto-sub">Messages in this deal</div>
          {traces.length === 0 ? (
            <p className="muted">None yet. They appear here once a deal starts.</p>
          ) : (
            <div className="traces">
              {traces.map((t) => (
                <div className="trace" key={t.round}>
                  <button
                    className="trace-head"
                    onClick={() => setOpen(open === t.round ? null : t.round)}
                    aria-expanded={open === t.round}
                  >
                    <span className="trace-round">R{t.round}</span>
                    <span className="trace-route">
                      {t.from} → {t.to}
                    </span>
                    <code>SendMessage</code>
                    <span className="trace-ms">{(t.ms / 1000).toFixed(1)}s</span>
                    <span className="trace-toggle">{open === t.round ? "Hide" : "Show"}</span>
                  </button>
                  {open === t.round && (
                    <div className="trace-body">
                      <div className="proto-sub">Request · POST {t.endpoint}</div>
                      <Code>{JSON.stringify(t.request, null, 2)}</Code>
                      <div className="proto-sub">Response</div>
                      <Code>{JSON.stringify(t.response, null, 2)}</Code>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {traces.length > 0 && (
            <p className="muted small">
              A reply contains the message and the terms, nothing else. Private
              notes and blocked attempts are never sent.
            </p>
          )}

          {directory && (
            <>
              <div className="proto-sub">Try it from a terminal</div>
              <Code>{`curl -s ${origin}/a2a/nimbus -H 'Content-Type: application/json' -H 'A2A-Version: 1.0' -d '{
  "jsonrpc": "2.0", "id": 1, "method": "SendMessage",
  "params": { "message": { "role": "ROLE_USER", "messageId": "m1",
    "parts": [
      { "text": "Here is our offer." },
      { "mediaType": "application/vnd.smartsign.offer+json",
        "data": { "offer": { "pricePerMillionTokens": 7, "monthlyVolumeMTokens": 1000,
                             "latencySLAms": 250, "uptimeSLApct": 99.9, "termMonths": 12 } } }
    ] } }
}'`}</Code>
            </>
          )}
        </div>
      </div>

      <div className="stage-card">
        <div className="stage-card-head">
          <div className="stage-card-title">Use it from an assistant (MCP)</div>
          <span className="stage-card-title">
            {directory ? `MCP ${directory.mcp.protocolVersion}` : ""}
          </span>
        </div>
        <div className="proto-body">
          <p className="muted">
            SmartSign is also an MCP server. An assistant such as Claude can
            look up these agents, ask what they are allowed to sign, make an
            offer, and check a signed contract.
          </p>
          <div className="tools">
            {(directory?.mcp.tools ?? []).map((t) => (
              <div className="tool" key={t.name}>
                <code>{t.name}</code>
                <span>{t.description}</span>
              </div>
            ))}
          </div>
          {directory && (
            <>
              <div className="proto-sub">Connect from Claude Code</div>
              <Code>{`claude mcp add --transport http smartsign ${directory.mcp.endpoint}`}</Code>
              <div className="proto-sub">Or call it directly</div>
              <Code>{`curl -s ${directory.mcp.endpoint} -H 'Content-Type: application/json' -d '{
  "jsonrpc": "2.0", "id": 1, "method": "tools/call",
  "params": { "name": "check_signing_authority",
              "arguments": { "agent": "atlas", "totalContractValue": 120000 } }
}'`}</Code>
            </>
          )}
        </div>
      </div>
    </>
  );
}
