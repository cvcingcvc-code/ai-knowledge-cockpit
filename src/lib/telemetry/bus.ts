import { EventEmitter } from "node:events";
import type { PipelineEvent } from "./types";

/**
 * Process-wide singleton event bus stored on globalThis so Next.js dev HMR
 * never splits emitters across route bundles.
 */
class TelemetryBus extends EventEmitter {
  publish(event: PipelineEvent) {
    this.emit("event", event);
  }

  subscribe(listener: (event: PipelineEvent) => void): () => void {
    this.on("event", listener);
    return () => {
      this.off("event", listener);
    };
  }
}

const g = globalThis as unknown as { __aiLabBus?: TelemetryBus };

export function getTelemetryBus(): TelemetryBus {
  if (!g.__aiLabBus) {
    const bus = new TelemetryBus();
    bus.setMaxListeners(100);
    g.__aiLabBus = bus;
  }
  return g.__aiLabBus;
}
