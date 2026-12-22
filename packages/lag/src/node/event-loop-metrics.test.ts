import { setTimeout as sleep } from "node:timers/promises";
import { afterEach, describe, expect, it } from "vitest";
import fc from "fast-check";
import { seedOf } from "@mark1russell7/rigor-generators";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { DataPointType, type MetricData } from "@opentelemetry/sdk-metrics";
import { HISTOGRAM_BOUNDARIES, METRIC_CATALOG, METRICS } from "../metric-catalog.js";
import * as nodeEntry from "./index.js";
import { recordEventLoop, type EventLoopMetricsDeps } from "./event-loop-metrics.js";
import { foldTicks, type NodeTimer } from "./event-loop.js";

type FakeTimer = NodeTimer & { readonly handler : () => void; fired : boolean; cleared : boolean; refed : boolean };

/** A clock and timers that the test controls. The fold chains one timer at a time. */
function fakeTimers() : { deps : EventLoopMetricsDeps<FakeTimer>; timers : FakeTimer[]; tickAt : (time : number) => void } {
    let now = 0;
    const timers : FakeTimer[] = [];
    const deps : EventLoopMetricsDeps<FakeTimer> = {
        clock : { now : () => now },
        setTimeout : (handler) => {
            const timer : FakeTimer = {
                handler,
                fired : false,
                cleared : false,
                refed : true,
                unref() {
                    this.refed = false;
                    return this;
                },
            };
            timers.push(timer);
            return timer;
        },
        clearTimeout : (timer) => {
            timer.cleared = true;
        },
    };
    const tickAt = (time : number) : void => {
        now = time;
        const pending = timers.filter((timer) => !timer.fired && !timer.cleared);
        expect(pending).toHaveLength(1);
        const [timer] = pending;
        if (timer === undefined) return;
        timer.fired = true;
        timer.handler();
    };
    return { deps, timers, tickAt };
}

/** The metrics of a collection of the capture, by name. With the delta temporality, each collection gives the change after the last one. */
async function collect(capture : OwnSdkTelemetryCapture) : Promise<Map<string, MetricData>> {
    const { resourceMetrics } = await capture.metricReader.collect();
    return new Map(resourceMetrics.scopeMetrics.flatMap((scope) => scope.metrics).map((metric) => [metric.descriptor.name, metric]));
}

/** The one point of the counter of the blocks, or `undefined` when the counter has no point. */
function blockCount(metrics : Map<string, MetricData>) : { value : number; attributes : object } | undefined {
    const metric = metrics.get(METRICS.eventLoopBlocks.name);
    if (metric === undefined) return undefined;
    expect(metric.dataPointType).toBe(DataPointType.SUM);
    expect(metric.dataPoints).toHaveLength(1);
    const [point] = metric.dataPoints;
    return { value : point!.value as number, attributes : point!.attributes };
}

/** The one point of the histogram of the durations, or `undefined` when the histogram has no point. */
function blockDurations(metrics : Map<string, MetricData>) : { count : number; sum : number; min : number; max : number; boundaries : number[]; attributes : object } | undefined {
    const metric = metrics.get(METRICS.eventLoopBlockDuration.name);
    if (metric === undefined) return undefined;
    expect(metric.dataPointType).toBe(DataPointType.HISTOGRAM);
    expect(metric.dataPoints).toHaveLength(1);
    const [point] = metric.dataPoints;
    const value = point!.value as { count : number; sum : number; min : number; max : number; buckets : { boundaries : number[] } };
    return { count : value.count, sum : value.sum, min : value.min, max : value.max, boundaries : value.buckets.boundaries, attributes : point!.attributes };
}

describe("recordEventLoop", () => {
    let capture : OwnSdkTelemetryCapture;

    afterEach(async () => {
        await capture.shutdown();
    });

    it("counts each gap over the limit as a block, and records its duration with no attribute", async () => {
        capture = captureTelemetry();
        const { deps, tickAt } = fakeTimers();
        const metrics = recordEventLoop(capture.meterProvider.getMeter("lag"), {}, deps);
        for (const time of [10, 20, 95, 105, 305, 315]) tickAt(time);

        const collected = await collect(capture);
        expect(blockCount(collected)).toEqual({ value : 2, attributes : {} });
        expect(blockDurations(collected)).toMatchObject({ count : 2, sum : 0.075 + 0.2, min : 0.075, max : 0.2, attributes : {} });
        metrics.stop();
    });

    it("records no block for a gap at the limit", async () => {
        capture = captureTelemetry();
        const { deps, tickAt } = fakeTimers();
        const metrics = recordEventLoop(capture.meterProvider.getMeter("lag"), { limitMs : 30 }, deps);
        for (const time of [30, 40, 70]) tickAt(time);

        const collected = await collect(capture);
        expect(blockCount(collected)).toBeUndefined();
        expect(blockDurations(collected)).toBeUndefined();
        tickAt(101);
        expect(blockCount(await collect(capture))).toEqual({ value : 1, attributes : {} });
        metrics.stop();
    });

    it("makes the instruments of the catalog, with the bucket boundaries of durations", async () => {
        capture = captureTelemetry();
        const { deps, tickAt } = fakeTimers();
        const metrics = recordEventLoop(capture.meterProvider.getMeter("lag"), {}, deps);
        tickAt(80);

        const collected = await collect(capture);
        for (const definition of [METRICS.eventLoopBlocks, METRICS.eventLoopBlockDuration]) {
            const descriptor = collected.get(definition.name)?.descriptor;
            expect(descriptor, definition.name).toMatchObject({ name : definition.name, unit : definition.unit, description : definition.description });
        }
        expect(blockDurations(collected)?.boundaries).toEqual(HISTOGRAM_BOUNDARIES.duration);
        metrics.stop();
    });

    it("unrefs its timer, stops it, and records nothing after stop()", async () => {
        capture = captureTelemetry();
        const { deps, timers, tickAt } = fakeTimers();
        const metrics = recordEventLoop(capture.meterProvider.getMeter("lag"), { resolutionMs : 5 }, deps);
        tickAt(5);
        expect(timers.every((timer) => !timer.refed)).toBe(true);
        metrics.stop();
        metrics.stop();
        expect(timers.at(-1)?.cleared).toBe(true);
        expect(timers.filter((timer) => timer.cleared)).toHaveLength(1);
        expect(await collect(capture)).toEqual(new Map());
    });

    it("refuses an option that is not valid, with its own name in the error", () => {
        capture = captureTelemetry();
        const meter = capture.meterProvider.getMeter("lag");
        const { deps } = fakeTimers();
        expect(() => recordEventLoop(meter, { resolutionMs : 0 }, deps)).toThrow("The option resolutionMs of recordEventLoop() is not valid: 0.");
        expect(() => recordEventLoop(meter, { limitMs : -1 }, deps)).toThrow("The option limitMs of recordEventLoop() is not valid: -1.");
    });

    it("counts the gaps over the limit and sums their durations, for any sequence of gaps", async () => {
        capture = captureTelemetry();
        const meter = capture.meterProvider.getMeter("lag");
        await fc.assert(fc.asyncProperty(
            fc.array(fc.integer({ min : 0, max : 500 }), { maxLength : 40 }),
            fc.integer({ min : 0, max : 200 }),
            async (gaps, limitMs) => {
                const { deps, tickAt } = fakeTimers();
                const metrics = recordEventLoop(meter, { limitMs }, deps);
                let time = 0;
                for (const gap of gaps) tickAt(time += gap);
                metrics.stop();

                const blocks = gaps.filter((gap) => gap > limitMs);
                const collected = await collect(capture);
                expect(blockCount(collected)?.value).toBe(blocks.length === 0 ? undefined : blocks.length);
                const sum = blockDurations(collected)?.sum;
                if (blocks.length === 0) expect(sum).toBeUndefined();
                else expect(sum).toBeCloseTo(blocks.reduce((total, gap) => total + gap / 1000, 0), 9);
            },
        ), { seed : seedOf("lag/node recordEventLoop: count and sum of blocks"), numRuns : 100 });
    });

    it("records a real block of the event loop of Node.js", async () => {
        capture = captureTelemetry();
        const metrics = recordEventLoop(capture.meterProvider.getMeter("lag"));
        await sleep(30);
        const start = performance.now();
        while (performance.now() - start < 120) { /* A block of 120 ms */ }
        await sleep(30);
        metrics.stop();

        // The gap of the block is at least its length, so this bound holds on a slow computer too.
        const durations = blockDurations(await collect(capture));
        expect(durations?.count).toBeGreaterThanOrEqual(1);
        expect(durations?.max).toBeGreaterThanOrEqual(0.12);
    });
});

describe("the entry /node and the metric catalog", () => {
    it("exports recordEventLoop, the monitor of the catalog metrics of Node.js", () => {
        const monitors = METRIC_CATALOG.filter((metric) => metric.monitor === "recordEventLoop").map((metric) => metric.name);
        expect(monitors).toEqual(["lag.event_loop.blocks", "lag.event_loop.block.duration"]);
        expect(typeof nodeEntry.recordEventLoop).toBe("function");
    });
});

describe("foldTicks", () => {
    it("gives spans with no delay when it has no histogram, and gives each block to onBlock also when the span keeps none", () => {
        const { deps, tickAt } = fakeTimers();
        const seen : number[] = [];
        const watch = foldTicks("test", { maxBlocks : 0 }, deps, (block) => seen.push(block.durationMs));
        tickAt(60);
        tickAt(70);
        const span = watch.span();
        expect(span.delay).toBeUndefined();
        expect(span.blocks).toEqual([]);
        expect(span.blockCount).toBe(1);
        expect(seen).toEqual([60]);
        watch.stop();
        expect(() => watch.span()).toThrow("test(): span() after stop().");
    });
});
