import { describe, expect, it } from "vitest";
import { WorkerStall, replyOrStall, retryOnStall } from "./worker-stall.js";

/** A probe that gives one item of `outcomes` for each call: an error rejects. */
function probeOf(...outcomes : readonly (string | Error)[]) : { probe : () => Promise<string>; calls : () => number } {
    let calls = 0;
    const probe = async () : Promise<string> => {
        const outcome = outcomes[calls++];
        if (outcome === undefined) throw new Error("The probe has no more outcomes.");
        if (outcome instanceof Error) throw outcome;
        return outcome;
    };
    return { probe, calls : () => calls };
}

describe("the one retry after a stall of a worker", () => {
    it("probes one time and gives no reading without a stall", async () => {
        const { probe, calls } = probeOf("first", "second");
        const readings : WorkerStall[] = [];
        expect(await retryOnStall(probe, (stall) => { readings.push(stall); })).toBe("first");
        expect(calls()).toBe(1);
        expect(readings).toEqual([]);
    });

    it("probes one more time after a stall, and the retry is a reading", async () => {
        const stall = new WorkerStall("service-worker", "operate", "the worker completed no operation.");
        const { probe, calls } = probeOf(stall, "second");
        const readings : WorkerStall[] = [];
        expect(await retryOnStall(probe, (reading) => { readings.push(reading); })).toBe("second");
        expect(calls()).toBe(2);
        expect(readings).toEqual([stall]);
    });

    it("rejects with the second stall: a behavior that stays does not hide", async () => {
        const second = new WorkerStall("shared-worker", "report");
        const { probe, calls } = probeOf(new WorkerStall("shared-worker", "operate"), second, "third");
        await expect(retryOnStall(probe, () => {})).rejects.toBe(second);
        expect(calls()).toBe(2);
    });

    it("does not probe again after an error that is not a stall", async () => {
        const error = new Error("The service worker became redundant.");
        const { probe, calls } = probeOf(error, "second");
        await expect(retryOnStall(probe, () => {})).rejects.toBe(error);
        expect(calls()).toBe(1);
    });
});

describe("the time limit of a reply", () => {
    it("gives the reply, or a stall with its operation and its phase", async () => {
        expect(await replyOrStall(Promise.resolve([1]), "shared-worker", "report", 1_000)).toEqual([1]);
        const never = new Promise<never>(() => {});
        await expect(replyOrStall(never, "shared-worker", "report", 5)).rejects.toMatchObject({ name : "WorkerStall", operation : "shared-worker", phase : "report" });
    });
});
