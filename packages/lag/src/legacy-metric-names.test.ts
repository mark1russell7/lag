import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { LEGACY_METRIC_NAMES, withLegacyMetricNames } from "./legacy-metric-names.js";
import { fanOutMeter } from "./meters.js";
import { DURATION_BOUNDARIES_MS, HISTOGRAM_BOUNDARIES, METRICS, METRIC_CATALOG, createCounter, createHistogram } from "./metric-catalog.js";
import { createRecordingMeter } from "./test-utils.js";

/** The metrics that never had an old name: the release that renamed the 45 metrics added them. */
const NEVER_RENAMED : readonly string[] = [METRICS.eventLoopBlocks.name, METRICS.eventLoopBlockDuration.name];

describe("LEGACY_METRIC_NAMES", () => {
    it("maps each old name of the form lag_ ... to one new name, and the new names are the catalog without the metrics that never had an old name", () => {
        const entries = Object.entries(LEGACY_METRIC_NAMES);
        expect(entries).toHaveLength(45);
        for (const [old, current] of entries) {
            expect(old, old).toMatch(/^lag_[a-z0-9_]+$/);
            expect(current, current).toMatch(/^lag(\.[a-z0-9_]+)+$/);
        }
        expect(new Set(Object.values(LEGACY_METRIC_NAMES)).size).toBe(45);
        expect([...Object.values(LEGACY_METRIC_NAMES), ...NEVER_RENAMED].sort()).toEqual(METRIC_CATALOG.map(m => m.name).sort());
    });

    it("gives each old histogram the suffix _histogram, and no old counter", () => {
        for (const [old, current] of Object.entries(LEGACY_METRIC_NAMES)) {
            const definition = METRIC_CATALOG.find(m => m.name === current)!;
            expect(old.endsWith("_histogram"), old).toBe(definition.kind === "histogram");
        }
    });
});

describe("withLegacyMetricNames", () => {
    it("records a duration under the new name in seconds and under the old name in milliseconds", () => {
        const recording = createRecordingMeter();
        createHistogram(withLegacyMetricNames(recording.meter), METRICS.drift).record(0.25, { source : "throttled-step" });

        expect(recording.values("lag.drift.delay")).toEqual([0.25]);
        expect(recording.values("lag_drift_histogram")).toEqual([250]);
        const [current, legacy] = recording.instruments();
        expect([current!.unit, legacy!.unit]).toEqual(["s", "ms"]);
        expect(current!.advice?.explicitBucketBoundaries).toEqual(HISTOGRAM_BOUNDARIES.duration);
        expect(legacy!.advice?.explicitBucketBoundaries).toEqual(DURATION_BOUNDARIES_MS);
        expect(recording.records().get("lag_drift_histogram")![0]!.attributes).toEqual({ source : "throttled-step" });
    });

    it("keeps the value and the unit of a histogram that is not a duration", () => {
        const recording = createRecordingMeter();
        createHistogram(withLegacyMetricNames(recording.meter), METRICS.memoryUsage).record(0.5);

        expect(recording.values("lag.memory.usage")).toEqual([0.5]);
        expect(recording.values("lag_memory_usage_ratio_histogram")).toEqual([0.5]);
        expect(recording.instruments().map(i => i.unit)).toEqual(["1", "1"]);
    });

    it("adds a counter under both names with the same attributes", () => {
        const recording = createRecordingMeter();
        createCounter(withLegacyMetricNames(recording.meter), METRICS.stalls).add(2, { kind : "hang" });

        expect(recording.sum("lag.stalls")).toBe(2);
        expect(recording.sum("lag_stalls")).toBe(2);
        expect(recording.records().get("lag_stalls")![0]!.attributes).toEqual({ kind : "hang" });
    });

    it("makes an instrument that has no old name one time, as it is", () => {
        const recording = createRecordingMeter();
        const meter = withLegacyMetricNames(recording.meter);
        meter.createHistogram("my.own.duration", { unit : "s" }).record(1);
        meter.createCounter("my.own.count", { unit : "1" }).add(1);

        expect(recording.instruments().map(i => i.name)).toEqual(["my.own.duration", "my.own.count"]);
    });

    it("gives each metric of the catalog an old instrument that the recording meter can tell apart", () => {
        const recording = createRecordingMeter();
        const meter = withLegacyMetricNames(recording.meter);
        for (const definition of METRIC_CATALOG) {
            if (definition.kind === "histogram") createHistogram(meter, definition).record(1);
            else createCounter(meter, definition).add(1);
        }
        const names = recording.instruments().map(i => i.name);
        expect(names).toHaveLength(2 * 45 + NEVER_RENAMED.length);
        for (const old of Object.keys(LEGACY_METRIC_NAMES)) expect(names, old).toContain(old);
    });

    it("gives the old value in milliseconds for any duration in seconds, to the precision of the old metric", () => {
        fc.assert(fc.property(fc.integer({ min : 0, max : 3_600_000_000 }), (microseconds) => {
            const seconds = microseconds / 1_000_000;
            const recording = createRecordingMeter();
            createHistogram(withLegacyMetricNames(recording.meter), METRICS.macrotask).record(seconds);
            const [old] = recording.values("lag_macrotask_histogram");
            expect(old).toBeCloseTo(microseconds / 1000, 9);
        }));
    });

    it("works inside a fan-out meter", () => {
        const recording = createRecordingMeter();
        const meter = fanOutMeter(withLegacyMetricNames(recording.meter));
        createHistogram(meter, METRICS.workerMainBlock).record(0.002);
        expect(recording.values("lag_worker_main_block_histogram")).toEqual([2]);
    });
});
