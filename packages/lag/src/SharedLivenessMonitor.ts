import type { Logger } from "./types.js";
import type { WorkerLike } from "./WorkerLagMonitor.js";
import type { WorkerToMainMessage } from "./worker-protocol.js";

export type SharedLivenessOptions = {
    /** A counter that does not change for this long is a block. The default is 50 ms. */
    thresholdMs? : number;
    /** The interval at which the worker reads the counter. The default is 5 ms. */
    pollIntervalMs? : number;
};

const DEFAULT_THRESHOLD_MS = 50;
const DEFAULT_POLL_INTERVAL_MS = 5;

/**
 * The main-thread side of the shared-memory liveness watcher. It gives the
 * worker the shared buffer and receives the blocks that the worker saw. The
 * main thread must beat the counter frequently (refer to
 * `beatingSetTimeout`).
 *
 * This monitor is different from Long Animation Frames: it operates in each
 * engine that supports `SharedArrayBuffer`, also in Firefox and Safari.
 * Cross-origin isolation is necessary for it.
 */
export class SharedLivenessMonitor {
    private readonly worker : WorkerLike;
    private readonly buffer : SharedArrayBuffer;
    private readonly report : (blockDurationMs : number) => void;
    private readonly logger : Logger;
    private readonly options : SharedLivenessOptions;
    private running = false;
    private readonly onMessage = (event : { data : WorkerToMainMessage }) : void => {
        const message = event.data;
        if (message?.type !== "liveness-block") return;
        try {
            this.report(message.durationMs);
        } catch (error) {
            this.logger.log("error", "Error processing a liveness block.", { error, type : "SharedLivenessMonitor" });
        }
    };

    constructor(
        worker : WorkerLike,
        buffer : SharedArrayBuffer,
        report : (blockDurationMs : number) => void,
        logger : Logger,
        options : SharedLivenessOptions = {},
    ) {
        this.worker = worker;
        this.buffer = buffer;
        this.report = report;
        this.logger = logger;
        this.options = options;
        this.start();
    }

    start() : void {
        if (this.running) return;
        this.running = true;
        this.worker.addEventListener("message", this.onMessage);
        this.worker.postMessage({
            type : "liveness-start",
            buffer : this.buffer,
            thresholdMs : this.options.thresholdMs ?? DEFAULT_THRESHOLD_MS,
            pollIntervalMs : this.options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS,
        });
    }

    stop() : void {
        if (!this.running) return;
        this.running = false;
        this.worker.removeEventListener("message", this.onMessage);
        this.worker.postMessage({ type : "liveness-stop" });
    }
}
