/**
 * The stall of an engine in a probe of a worker, and the one retry after it.
 * A stall is a fact about the engine on a busy runner, not about the behavior
 * that the probe measures. This file has no browser API.
 */

/**
 * A probe worker that gives no reply in this time has a stall of the engine.
 * It does not wait for the block of 2 s. In one CI run (16 October 2026),
 * the OPFS lookup of a Firefox worker gave no reply in 20 s. The two other
 * OPFS probes of the same run completed in 37 ms and 64 ms.
 */
export const REPLY_TIMEOUT_MS = 8_000;

/**
 * The part of a probe that did not complete. `prepare` is the start of the
 * worker, `operate` is the operation, and `report` is the list of the
 * completed operations.
 */
export type StallPhase = "prepare" | "operate" | "report";

/** The probe worker gave no reply in `REPLY_TIMEOUT_MS`, or it completed no operation. */
export class WorkerStall extends Error {
    readonly operation : string;
    readonly phase : StallPhase;

    constructor(operation : string, phase : StallPhase, fact : string = `the worker gave no reply to "${phase}" in ${REPLY_TIMEOUT_MS} ms.`) {
        super(`${operation}: ${fact}`);
        this.operation = operation;
        this.phase = phase;
        this.name = "WorkerStall";
    }
}

/** This function gives the reply of a worker. Without a reply in `timeoutMs`, the promise rejects with a `WorkerStall`. */
export function replyOrStall<T>(reply : Promise<T>, operation : string, phase : StallPhase, timeoutMs : number = REPLY_TIMEOUT_MS) : Promise<T> {
    let timer : ReturnType<typeof setTimeout> | undefined;
    const stall = new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new WorkerStall(operation, phase)), timeoutMs);
    });
    return Promise.race([reply, stall]).finally(() => clearTimeout(timer));
}

/**
 * This function gives the result of `probe`, and probes one more time after a
 * stall. One stall is a stall of the engine on the runner. A second stall
 * rejects with the phase that did not complete, and each other error rejects
 * at once. `onRetry` gets the stall before the second probe, so each retry is
 * a reading.
 */
export async function retryOnStall<T>(probe : () => Promise<T>, onRetry : (stall : WorkerStall) => void | Promise<void>) : Promise<T> {
    try {
        return await probe();
    } catch (error) {
        if (!(error instanceof WorkerStall)) throw error;
        await onRetry(error);
        return probe();
    }
}
