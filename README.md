# SmartSign — Autonomous Agreement & Settlement

**Two AI agents negotiate, sign, and settle a commercial contract — each acting under authority a human signed off, with a result anyone can verify.**

A live demo of agentic contracting. Two agents, each acting for a different
company with its own private limits, negotiate a deal over the A2A protocol,
draft a contract, clear a governance checkpoint, sign with their own persistent
identities, and settle the first payment. The finished agreement is sealed into
a single file that can be checked independently.

The question it is built around: **when an agent signs, what makes that
signature worth anything?** SmartSign's answer has four parts.

| | |
|---|---|
| **Identity** | Every agent and every human principal has a persistent Ed25519 key, expressed as a `did:key`. The public key is encoded in the ID itself, so a signature can be checked without asking anyone for a key. |
| **Delegated authority** | Before a run, a human principal at each company signs a delegation for its agent: what it may do, the most it may commit, when a human must co-sign, and when the grant expires. The agent's negotiating limits stay private — the delegation carries only a salted hash of them. |
| **Enforced limits** | Hard limits are checked in code, not just written in a prompt. An offer that breaks one is blocked before the counterparty sees it; an agent that cannot comply walks away. Before signing, each agent re-checks the final deal against its delegation. |
| **Verifiable record** | The executed agreement is an *envelope*: contract, signatures, delegations, any human co-signature, the payment mandate, the negotiation transcript, and a hash-chained audit trail, sealed by a notary key. `/verify` re-checks every signature from the file and confirms the notary, agents and principals are the ones this instance knows. |

## What happens in a run

| Stage | What happens |
|-------|--------------|
| **1 · Delegate** | Each principal signs a delegation for its agent. The agents verify each other's credentials before exchanging a word. |
| **2 · Negotiate** | The agents alternate turns as A2A `SendMessage` calls. Each move shows the public message and, for the audience only, the agent's private note. The policy engine screens every move. |
| **3 · Draft** | The agreed terms become a structured contract that names both agents' IDs. |
| **4 · Govern** | If the contract value is above the buyer agent's autonomous limit, execution stops until a human co-signs. That co-signature is a real signature by the principal's key and travels with the agreement. |
| **5 · Sign** | Each agent signs a statement naming the contract hash, the envelope, and the delegation it is acting under. |
| **6 · Settle** | The buyer's agent signs a single-use payment mandate; the simulated MPP rail settles the first payment. |
| **7 · Verify** | The sealed envelope can be verified in the Trust tab, at `/verify`, over `POST /api/verify`, or through MCP. |

## The console

- **Scenario presets** — *Balanced*, *Tight budget*, *No deal possible* — and editable hard limits for both sides, so you can see a deal, a squeeze, and a walk-away.
- **Deal tab** — a chart of both sides' prices converging against their private limits, the transcript, the contract, the co-sign checkpoint, settlement, and the receipt.
- **Trust tab** — the delegation chain for each agent, the audit trail, a verifier with a "change the price by $1" button that shows what tampering looks like, and an envelope viewer you can browse section by section and copy from. Before any run, it can load a sample envelope (`GET /api/sample`: scripted negotiation, real signatures).
- **Protocol tab** — agent cards, the A2A wire trace for the run, and copy-paste commands for the A2A and MCP endpoints.

## For other agents

**A2A (Agent2Agent protocol, v1.0).** Each agent is an endpoint:

```
GET  /a2a                                        directory of agents
GET  /a2a/{atlas|nimbus}/.well-known/agent-card.json
POST /a2a/{atlas|nimbus}                         JSON-RPC, method SendMessage
```

Send an offer as a data part with media type
`application/vnd.smartsign.offer+json`; the reply carries the agent's message
and its move. The agent's private note and any blocked attempts never go on the
wire.

**MCP.** `POST /mcp` is a stateless MCP server (revision 2026-07-28, and it
still answers `initialize` for clients on earlier revisions):

| Tool | Purpose |
|------|---------|
| `list_agents` | Who the agents are, their IDs, endpoints, and public authority |
| `check_signing_authority` | Can this agent sign a deal of this size, and would a human need to co-sign? |
| `negotiate_turn` | Put an offer to an agent and get its move |
| `verify_envelope` | Verify an executed agreement |

```bash
claude mcp add --transport http smartsign https://<your-host>/mcp
```

## What's real vs. simulated

- **Real:** the negotiation (live Claude API calls), policy enforcement, every
  signature — delegations, agent signatures, the human co-signature, the
  payment mandate, the notary seal — the audit chain, and the A2A and MCP
  endpoints.
- **Simulated:** the payment rail and wallet balances (no money moves), and the
  binding between an ID and a real company. In production the principal's ID
  would be anchored to something a counterparty already trusts, such as the
  company's domain, and the principal's key would live with the human (a
  passkey or an HSM), not on this server.
- **Demo shortcut:** all keys are derived from one server secret,
  `SMARTSIGN_KEY_SEED`, so identities persist with no database. If it is not
  set, a public demo seed is used and the signatures prove nothing about who
  holds the key.

The A2A and MCP endpoints are open and each negotiation turn costs a model
call. Put them behind auth or a rate limit before sharing a deployment widely.

## Architecture

```
app/
  page.tsx                  the console: Deal / Trust / Protocol
  verify/page.tsx           standalone envelope verifier
  api/negotiate/route.ts    SSE: delegate → negotiate → draft → gate → sealed draft
  api/finalize/route.ts     SSE: co-sign → authority check → sign → settle → sealed envelope
  api/verify/route.ts       stateless envelope verification
  a2a/…                     agent directory, agent cards, JSON-RPC endpoints
  mcp/route.ts              MCP server
lib/
  identity.ts               seed-derived Ed25519 keys, did:key, proofs
  delegation.ts             delegation credentials and their checks
  policy.ts                 hard-limit checks (shared by server and browser)
  agents.ts                 one agent turn: model call + policy screening
  a2a.ts                    agent cards and the SendMessage handler
  negotiation.ts            the alternating-turns loop, over A2A
  audit.ts                  hash-chained audit trail
  envelope.ts               sealing and verification
  signing.ts · mpp.ts · contract.ts · scenario.ts · mcp.ts
```

The finalize step will not sign anything it cannot trace to a real
negotiation: the draft it receives must carry an intact notary seal, the deal
must sit inside each agent's delegation and private limits, and a required
human approval must be given.

The agents run on **Claude Opus 5.5** at low effort, which keeps each round
quick in a live demo of roughly eight sequential calls.

## Run it

```bash
npm install
# put these in .env.local
#   ANTHROPIC_API_KEY=sk-ant-...
#   SMARTSIGN_KEY_SEED=<any long random string>
npm run dev
```

Open <http://localhost:3000>, pick a scenario, then **Run autonomous deal**.

## Stack

Next.js 16 · React 19 · TypeScript · Tailwind v4 · Anthropic Claude API · `node:crypto` (Ed25519) · A2A 1.0 · MCP
