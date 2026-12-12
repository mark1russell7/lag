import { afterEach, describe, expect, it } from "vitest";
import { captureTelemetry, type OwnSdkTelemetryCapture } from "@mark1russell7/rigor-testkit/otel";
import { METRIC_CATALOG, createCounter, createHistogram } from "./metric-catalog.js";

/**
 * The name and the unit of each metric, as the OpenTelemetry SDK exports
 * them. The dashboards, the recording rules and the alerts use these names.
 * Thus a change in this table is a breaking change of the package.
 *
 * The names follow the naming rules of the OpenTelemetry semantic
 * conventions (docs/general/naming.md and docs/general/metrics.md): dot
 * namespaces, snake_case components, no unit in the name, durations in
 * seconds, and plural counters with a singular annotation as the unit.
 */
const NAMES_AND_UNITS : Readonly<Record<string, string>> = {
    "lag.drift.delay" : "s",
    "lag.drift.unread_steps" : "{step}",
    "lag.drift.throttle_starts" : "{start}",
    "lag.drift.baseline" : "s",
    "lag.macrotask.delay" : "s",
    "lag.discarded_samples" : "{sample}",
    "lag.stalls" : "{stall}",
    "lag.stall.duration" : "s",
    "lag.worker.main_block" : "s",
    "lag.worker.self_lag" : "s",
    "lag.worker.clock_offset" : "s",
    "lag.main_thread.hangs" : "{hang}",
    "lag.main_thread.hang.duration" : "s",
    "lag.long_animation_frame.blocking_duration" : "s",
    "lag.long_animation_frame.duration" : "s",
    "lag.event_timing.duration" : "s",
    "lag.event_timing.input_delay" : "s",
    "lag.event_timing.processing_duration" : "s",
    "lag.event_timing.presentation_delay" : "s",
    "lag.layout_shift.score" : "1",
    "lag.page_view.inp" : "s",
    "lag.page_view.cls" : "1",
    "lag.page_view.lcp" : "s",
    "lag.page_view.fcp" : "s",
    "lag.page_view.ttfb" : "s",
    "lag.frame.delta" : "s",
    "lag.frames" : "{frame}",
    "lag.idle.time_remaining" : "s",
    "lag.idle.gap" : "s",
    "lag.idle.callbacks" : "{callback}",
    "lag.scheduling.microtask.delay" : "s",
    "lag.scheduling.macrotask.delay" : "s",
    "lag.scheduling.message_channel.delay" : "s",
    "lag.memory.used" : "By",
    "lag.memory.utilization" : "1",
    "lag.pressure.state" : "1",
    "lag.gc.collections" : "{collection}",
    "lag.lifecycle.transitions" : "{transition}",
    "lag.timer.calibrations" : "{calibration}",
    "lag.clock.resolution" : "s",
    "lag.clock.skew" : "s",
    "lag.clock.jumps" : "{jump}",
    "lag.browser_reports" : "{report}",
    "lag.liveness.block.duration" : "s",
    "lag.long_callback.duration" : "s",
};

describe("metric names and units in the OpenTelemetry SDK", () => {
    let capture : OwnSdkTelemetryCapture | undefined;

    afterEach(async () => {
        await capture?.shutdown();
        capture = undefined;
    });

    it("exports each metric of the catalog with the name and the unit of the table", async () => {
        capture = captureTelemetry();
        const meter = capture.meterProvider.getMeter("lag");
        for (const definition of METRIC_CATALOG) {
            if (definition.kind === "histogram") createHistogram(meter, definition).record(0.25);
            else createCounter(meter, definition).add(1);
        }

        const { resourceMetrics, errors } = await capture.metricReader.collect();
        expect(errors).toEqual([]);
        const exported = resourceMetrics.scopeMetrics.flatMap(scope => scope.metrics).map(metric => [metric.descriptor.name, metric.descriptor.unit] as const);
        expect(exported).toHaveLength(METRIC_CATALOG.length);
        expect(Object.fromEntries(exported)).toEqual(NAMES_AND_UNITS);
    });

    it("exports the names that the catalog test checks against the naming rules", () => {
        expect(METRIC_CATALOG.map(definition => definition.name).sort()).toEqual(Object.keys(NAMES_AND_UNITS).sort());
    });
});
