# SmartSign — Autonomous Agreement & Settlement

**Two AI agents negotiate, draft, sign, and settle a commercial contract — with no human in the loop except a governance checkpoint.**

A live, watch-it-happen demo of agentic contracting: two autonomous agents
(each acting for a different company, each with its own private mandate)
negotiate a deal across multiple rounds, converge on terms, generate a
contract, clear a governance guardrail, cryptographically sign the agreement,
and settle the first payment over a **Machine Payments Protocol (MPP)** rail.

Built for a conversation about where agentic AI meets the agreement lifecycle.

---

## What it shows

| Stage | What happens |
|-------|--------------|
| **1 · Negotiate** | A buyer-side agent and a vendor-side agent take turns. Each has a *confidential mandate* (hard limits, targets, strategy) the other never sees. They make offers, concede, and converge — or walk away. Every move shows the public message **and** the agent's private reasoning. |
| **2 · Draft** | The agreed terms are turned into a structured contract — parties, recitals, economics, six numbered clauses. |
| **3 · Govern** | A configurable governance guardrail evaluates the deal. Total contract value above the threshold **pauses** for human approval; below it, the agents proceed autonomously. |
| **4 · Sign** | Each agent generates an Ed25519 keypair and signs the SHA-256 hash of the contract. Both signatures are independently verified. |
| **5 · Settle** | Payment settles agent-to-agent over the MPP rail: an HTTP-402-style payment request → a signed payment mandate → atomic settlement on a ledger → a receipt. |

The whole run streams live to a three-panel console: the two agents on the
sides, the deal unfolding in the center.

## The scenario

A wholesale deal for **managed LLM inference capacity** — the cleanest case
for a machine economy, where one agent literally buys compute from another.

- **ATLAS** — procurement agent for *Meridian Robotics*, sourcing inference for an autonomous drone fleet.
- **NIMBUS** — revenue agent for *Cirrus Compute*, selling reserved capacity on a GPU cluster.

They negotiate five terms: price per 1M tokens, monthly volume commitment,
p99 latency SLA, uptime SLA, and contract length. Their mandates genuinely
conflict — the negotiation has real tension and a non-scripted outcome.

## On "MPP" — the Machine Payments Protocol

As agents start transacting on each other's behalf, they need a payment layer
built for machines, not checkout forms. This demo's MPP rail models the shape
of that emerging space:

- an **HTTP 402 "Payment Required"** request (cf. Coinbase **x402**),
- a **signed, single-use payment mandate** from the payer agent (cf. Google's **Agent Payments Protocol / AP2**),
- **atomic settlement** recorded to a ledger, then a receipt and a forward schedule.

The MPP rail here is **fully simulated** — no real funds move — but the
handshake mirrors how real agent-to-agent payment standards are converging.

## What's real vs. simulated

- **Real:** the negotiation (live Claude API calls, structured tool output), the contract hashing, and the **Ed25519 signatures** — keypairs, signing, and verification all run through Node's built-in `node:crypto`.
- **Simulated:** the MPP payment rail and wallet balances. No money moves.

> Signatures are genuine because Node's crypto needs zero extra setup — it
> costs nothing and the demo holds up to "is that an actual signature?".

## Architecture

```
app/
  page.tsx                 three-panel console; consumes both SSE streams
  api/negotiate/route.ts   SSE: negotiation loop → contract draft → governance gate
  api/finalize/route.ts    SSE: Ed25519 signing → MPP settlement → receipt
lib/
  agents.ts                each agent = a Claude call with a private mandate + forced tool output
  negotiation.ts           the alternating-turns orchestration loop
  contract.ts              deterministic contract drafting from agreed terms
  signing.ts               real Ed25519 sign + verify over the contract hash
  mpp.ts                   the simulated Machine Payments Protocol rail
  scenario.ts              agent profiles + confidential mandates
components/                AgentPanel, MoveCard, ContractDoc, MppRail
```

Both phases stream **Server-Sent Events** so the UI animates as the deal
happens. The two negotiating agents run on **Claude Sonnet 4.6** — chosen for
low per-round latency in a live, ~10-call demo — and emit each move through a
forced structured tool call, so output is always valid.

## Run it

```bash
npm install
# Set your key (or put ANTHROPIC_API_KEY=... in .env.local)
export ANTHROPIC_API_KEY=sk-ant-...
npm run dev
```

Open <http://localhost:3000>, then **Run autonomous deal**.

- Leave the **governance guardrail** on (default) to hit the human-approval checkpoint.
- Turn it off for a fully autonomous, end-to-end run.
- Raise/lower the threshold to control when the deal pauses for a human.

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind v4 · Anthropic Claude API · `node:crypto` (Ed25519)
