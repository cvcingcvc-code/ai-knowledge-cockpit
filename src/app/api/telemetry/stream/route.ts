import { NextRequest } from "next/server";
import { getTelemetryBus } from "@/lib/telemetry/bus";
import { listEventsSince } from "@/lib/telemetry/emit";
import type { PipelineEvent } from "@/lib/telemetry/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const sinceParam = sp.get("since") ?? req.headers.get("last-event-id");
  const sinceId = sinceParam ? Math.max(0, Number(sinceParam) || 0) : 0;
  const itemRefFilter = sp.get("item_ref");

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const send = (ev: PipelineEvent) => {
        if (closed) return;
        if (itemRefFilter && ev.item_ref !== itemRefFilter) return;
        try {
          const payload = `id: ${ev.id}\nevent: pipeline\ndata: ${JSON.stringify(ev)}\n\n`;
          controller.enqueue(encoder.encode(payload));
        } catch {
          cleanup();
        }
      };

      const sendComment = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: ${text}\n\n`));
        } catch {
          cleanup();
        }
      };

      // Send initial ready comment
      sendComment(`connected since=${sinceId}`);

      // Backfill missed events if since > 0
      if (sinceId > 0) {
        const missed = listEventsSince(sinceId, 500);
        for (const ev of missed) {
          send(ev);
        }
      }

      const unsub = getTelemetryBus().subscribe(send);
      const heartbeat = setInterval(() => {
        sendComment(`ping ${Date.now()}`);
      }, 15_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsub();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };

      req.signal.addEventListener("abort", cleanup);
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
