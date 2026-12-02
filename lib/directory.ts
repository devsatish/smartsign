// Shape of GET /a2a — the agent directory the console reads on load.

export interface DirectoryAgent {
  agent: "atlas" | "nimbus";
  name: string;
  role: string;
  organization: string;
  did: string;
  principal: { title: string; did: string };
  a2a: { endpoint: string; card: string };
  authority: { maxCommitment: number; humanCosignAbove: number | null };
}

export interface Directory {
  agents: DirectoryAgent[];
  a2aVersion: string;
  mcp: {
    endpoint: string;
    protocolVersion: string;
    tools: { name: string; title: string; description: string }[];
  };
  notaryDid: string;
  demoKeys: boolean;
}

/** did:key:z6Mk…abcd — enough to recognize, short enough to read. */
export function shortDid(did: string | undefined | null): string {
  if (!did) return "—";
  const tail = did.replace("did:key:", "");
  return tail.length > 16 ? `did:key:${tail.slice(0, 8)}…${tail.slice(-4)}` : did;
}
