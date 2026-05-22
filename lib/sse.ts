// Server-only: turns an async "run" function into a Server-Sent Events
// response. The run function receives an `emit` callback for streaming events.

import type { StreamEvent } from "./types";

export function sseResponse(
  run: (emit: (e: StreamEvent) => Promise<void>) => Promise<void>
): Response {
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = async (e: StreamEvent) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(e)}\n\n`));
      };
      try {
        await run(emit);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        await emit({ type: "error", message });
      } finally {
        await emit({ type: "done" });
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
