/**
 * The old names of the metrics, and a meter that records each metric under
 * its old name too. Version 0.6.0 renamed the 45 metrics to follow the
 * naming rules of OpenTelemetry, and it changed each duration from
 * milliseconds to seconds. A user with dashboards or alerts on the old names
 * can use `withLegacyMetricNames` while the queries move to the new names.
 *
 * @deprecated The old names and this meter go away in version 0.7.0.
 */
import type { Counter, Histogram, InstrumentAdvice, InstrumentOptions, Meter } from "./meter.js";

/**
 * The map from each old metric name to its new name. The old form has the
 * prefix `lag_`, underscores, and the suffix `_histogram` on each histogram.
 *
 * @deprecated The map goes away in version 0.7.0.
 */
export const LEGACY_METRIC_NAMES : Readonly<Record<string, string>> = {
    "lag_drift_histogram" : "lag.drift.delay",
    "lag_drift_unread_steps" : "lag.drift.unread_steps",
    "lag_drift_throttle_starts" : "lag.drift.throttle_starts",
    "lag_drift_baseline_histogram" : "lag.drift.baseline",
    "lag_macrotask_histogram" : "lag.macrotask.delay",
    "lag_samples_discarded" : "lag.samples.discarded",
    "lag_stalls" : "lag.stalls",
    "lag_stall_duration_histogram" : "lag.stall.duration",
    "lag_worker_main_block_histogram" : "lag.worker.main_block",
    "lag_worker_self_lag_histogram" : "lag.worker.self_lag",
    "lag_worker_clock_offset_histogram" : "lag.worker.clock_offset",
    "lag_main_thread_hangs" : "lag.main_thread.hangs",
    "lag_main_thread_hang_duration_histogram" : "lag.main_thread.hang.duration",
    "lag_loaf_blocking_histogram" : "lag.loaf.blocking",
    "lag_loaf_duration_histogram" : "lag.loaf.duration",
    "lag_event_duration_histogram" : "lag.event.duration",
    "lag_event_input_delay_histogram" : "lag.event.input_delay",
    "lag_event_processing_histogram" : "lag.event.processing",
    "lag_event_presentation_delay_histogram" : "lag.event.presentation_delay",
    "lag_layout_shift_histogram" : "lag.layout_shift.score",
    "lag_web_vital_inp_histogram" : "lag.web_vital.inp",
    "lag_web_vital_cls_histogram" : "lag.web_vital.cls",
    "lag_web_vital_lcp_histogram" : "lag.web_vital.lcp",
    "lag_web_vital_fcp_histogram" : "lag.web_vital.fcp",
    "lag_web_vital_ttfb_histogram" : "lag.web_vital.ttfb",
    "lag_frame_delta_histogram" : "lag.frame.delta",
    "lag_frames" : "lag.frames",
    "lag_idle_time_remaining_histogram" : "lag.idle.time_remaining",
    "lag_idle_gap_histogram" : "lag.idle.gap",
    "lag_idle_callbacks" : "lag.idle.callbacks",
    "lag_scheduling_microtask_histogram" : "lag.scheduling.microtask",
    "lag_scheduling_macrotask_histogram" : "lag.scheduling.macrotask",
    "lag_scheduling_message_channel_histogram" : "lag.scheduling.message_channel",
    "lag_memory_used_bytes_histogram" : "lag.memory.used",
    "lag_memory_usage_ratio_histogram" : "lag.memory.usage",
    "lag_pressure_state_histogram" : "lag.pressure.state",
    "lag_gc_events" : "lag.gc.events",
    "lag_lifecycle_transitions" : "lag.lifecycle.transitions",
    "lag_timer_calibrations" : "lag.timer.calibrations",
    "lag_clock_resolution_histogram" : "lag.clock.resolution",
    "lag_clock_skew_histogram" : "lag.clock.skew",
    "lag_clock_jumps" : "lag.clock.jumps",
    "lag_browser_reports" : "lag.browser_reports",
    "lag_liveness_block_histogram" : "lag.liveness.block",
    "lag_long_callback_duration_histogram" : "lag.long_callback.duration",
};

const OLD_NAME_OF : ReadonlyMap<string, string> = new Map(Object.entries(LEGACY_METRIC_NAMES).map(([old, current]) => [current, old]));

/** A duration of the old metrics was in milliseconds. The new histograms have seconds. */
const toMilliseconds = (seconds : number) : number => Number((seconds * 1000).toPrecision(12));

function legacyOptions(options : InstrumentOptions) : InstrumentOptions {
    if (options.unit !== "s") return options;
    const advice : InstrumentAdvice | undefined = options.advice?.explicitBucketBoundaries
        ? { ...options.advice, explicitBucketBoundaries : options.advice.explicitBucketBoundaries.map(toMilliseconds) }
        : options.advice;
    return { ...options, unit : "ms", ...(advice ? { advice } : {}) };
}

/**
 * This function gives a meter that records each metric under its new name
 * and under its old name. A histogram in seconds records the same value in
 * milliseconds under the old name, with the old unit and the old bucket
 * boundaries. An instrument that has no old name is made one time, as it is.
 *
 * ```ts
 * setupAllMonitors({ ...deps, meter : withLegacyMetricNames(api.metrics.getMeter("lag")) });
 * ```
 *
 * @deprecated The meter goes away in version 0.7.0. Move the dashboards and the alerts to the new names.
 */
export function withLegacyMetricNames(meter : Meter) : Meter {
    return {
        createHistogram : (name, options) => {
            const current = meter.createHistogram(name, options);
            const old = OLD_NAME_OF.get(name);
            if (old === undefined) return current;
            const legacy : Histogram = meter.createHistogram(old, legacyOptions(options));
            const scale = options.unit === "s" ? toMilliseconds : (value : number) => value;
            return {
                record : (value, attributes) => {
                    current.record(value, attributes);
                    legacy.record(scale(value), attributes);
                },
            };
        },
        createCounter : (name, options) => {
            const current = meter.createCounter(name, options);
            const old = OLD_NAME_OF.get(name);
            if (old === undefined) return current;
            const legacy : Counter = meter.createCounter(old, options);
            return {
                add : (value, attributes) => {
                    current.add(value, attributes);
                    legacy.add(value, attributes);
                },
            };
        },
    };
}
