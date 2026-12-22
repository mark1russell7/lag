/**
 * The catalog of all metrics and events that the instrumented factories
 * emit. The factories make their instruments from these definitions, and
 * the documentation shows them. A test makes sure that the instruments of
 * the factories agree with the catalog.
 *
 * The rules for each metric:
 * - The `kind` is a counter or a histogram. Thus, the values from many
 *   browsers aggregate correctly.
 * - The name follows the naming rules of OpenTelemetry. It has the prefix
 *   `lag.`, lower-case parts, and dots between the parts. It has no kind and
 *   no unit. A duration has the unit `s`. The exporter to Prometheus adds the
 *   suffix of the unit and the suffix `_total` of a counter.
 * - An attribute has a small, fixed set of values. A measured value, a
 *   timestamp or an ID is not an attribute at any time.
 */

import type { Attributes, Counter, Histogram, InstrumentOptions, Meter } from "./meter.js";
import { NAVIGATION_TYPES } from "./vitals/types.js";
import { CALLBACK_SOURCE_KINDS } from "./async-context/source-kind.js";

export type MetricKind = "histogram" | "counter";

export type MetricDefinition = {
    /** The name of the instrument, for example `lag.drift.delay`. */
    name : string;
    kind : MetricKind;
    /** The UCUM unit: `s`, `By`, `1` or a count in braces. A duration is in seconds. */
    unit : string;
    /** The monitor that emits the metric. */
    monitor : string;
    description : string;
    /** A map from each attribute name to its permitted values. */
    attributes : Readonly<Record<string, readonly string[]>>;
    /**
     * The advice to the SDK. Only a histogram has it: the bucket boundaries
     * for the explicit-bucket aggregation. An exponential histogram does not
     * use them.
     */
    advice? : { readonly explicitBucketBoundaries : readonly number[] };
};

/**
 * The bucket boundaries of a duration in milliseconds. The old metrics of
 * the unit `ms` used them. The boundaries of the new histograms in seconds
 * are these values divided by 1000.
 */
export const DURATION_BOUNDARIES_MS : readonly number[] = [
    0, 0.01, 0.05, 0.1, 0.5, 1, 2, 5, 10, 16, 25, 33, 50, 75, 100, 150, 200, 300, 500, 800,
    1_000, 1_800, 2_500, 3_000, 4_000, 5_000, 10_000, 30_000, 60_000,
];

/**
 * The bucket boundaries of the histograms, for the explicit-bucket
 * aggregation. Each bucket includes its upper boundary. The default buckets
 * of the OpenTelemetry SDK (0 to 10000) fit durations in milliseconds, not
 * durations in seconds. They put all scores and ratios into one bucket, and
 * all byte counts into the last bucket.
 *
 * - `duration`: seconds. The boundaries below 1 ms separate the clock
 *   resolutions (5 μs, 20 μs, 100 μs, 1 ms). The boundaries 16 ms and 33 ms
 *   are the frame budgets at 60 Hz and 30 Hz, and 50 ms is the long-task
 *   limit. The thresholds of the Web Vitals and the stall limit (5 s) are
 *   also boundaries. Thus the buckets give the exact number of each rating.
 *   Each boundary is the value in milliseconds (`DURATION_BOUNDARIES_MS`)
 *   divided by 1000.
 * - `score`: layout shifts, CLS and ratios from 0 to 1. The CLS thresholds
 *   0.1 and 0.25 are boundaries.
 * - `ordinal`: the pressure states 0 to 3. Each state has its own bucket.
 * - `bytes`: the powers of 2 from 1 MiB to 16 GiB.
 */
export const HISTOGRAM_BOUNDARIES : Readonly<Record<"duration" | "score" | "ordinal" | "bytes", readonly number[]>> = {
    duration : DURATION_BOUNDARIES_MS.map((ms) => ms / 1000),
    score : [0, 0.001, 0.01, 0.025, 0.05, 0.1, 0.15, 0.25, 0.5, 0.75, 0.9, 1],
    ordinal : [0, 1, 2, 3],
    bytes : Array.from({ length : 15 }, (_, index) => 2 ** (20 + index)),
};

/** The boundaries of a histogram with this unit, if the definition does not give other boundaries. */
const BOUNDARIES_OF_UNIT : Readonly<Record<string, readonly number[]>> = {
    s : HISTOGRAM_BOUNDARIES.duration,
    "1" : HISTOGRAM_BOUNDARIES.score,
    By : HISTOGRAM_BOUNDARIES.bytes,
};

/**
 * This function gives a duration in seconds, for a histogram with the unit
 * `s`. The browser APIs and the monitors measure in milliseconds.
 */
export function secondsOf(milliseconds : number) : number {
    return milliseconds / 1000;
}

export type MetricKey =
    | "drift" | "driftBaseline" | "driftUnreadSteps" | "driftThrottleStarts" | "macrotask"
    | "samplesDiscarded" | "stalls" | "stallDuration"
    | "workerMainBlock" | "workerSelfLag" | "workerClockOffset" | "hangs" | "hangDuration"
    | "loafBlocking" | "loafDuration"
    | "eventDuration" | "eventInputDelay" | "eventProcessing" | "eventPresentationDelay"
    | "layoutShift"
    | "vitalInp" | "vitalCls" | "vitalLcp" | "vitalFcp" | "vitalTtfb"
    | "frameDelta" | "frames"
    | "idleTimeRemaining" | "idleGap" | "idleCallbacks"
    | "schedulingMicrotask" | "schedulingMacrotask" | "schedulingMessageChannel"
    | "memoryUsed" | "memoryUsage"
    | "pressureState"
    | "gcEvents"
    | "lifecycleTransitions"
    | "timerCalibrations"
    | "clockResolution" | "clockSkew" | "clockJumps"
    | "browserReports"
    | "livenessBlock"
    | "longCallbackDuration"
    | "eventLoopBlocks" | "eventLoopBlockDuration";

const LIFECYCLE_STATES = ["active", "passive", "hidden", "frozen", "terminated"] as const;
const INTERACTION_TYPES = ["pointer", "keyboard", "other"] as const;
const PRESSURE_SOURCES = ["cpu", "thermals", "power", "memory"] as const;

function metric(
    name : string,
    kind : MetricKind,
    unit : string,
    monitor : string,
    description : string,
    attributes : Readonly<Record<string, readonly string[]>> = {},
    boundaries : readonly number[] | undefined = BOUNDARIES_OF_UNIT[unit],
) : MetricDefinition {
    const definition : MetricDefinition = { name, kind, unit, monitor, description, attributes };
    if (kind === "histogram" && boundaries) definition.advice = { explicitBucketBoundaries : boundaries };
    return definition;
}

export const METRICS : Readonly<Record<MetricKey, MetricDefinition>> = {
    drift : metric("lag.drift.delay", "histogram", "s", "DriftLag",
        "The lag of one window (approximately 100 ms) of chained timeouts: its duration minus the idle duration of its steps. Each block of the main thread in the window adds to the lag. The attribute `source` marks a value of one long step of throttled timers: that value can be false, because one timer that wakes off the grid gives the same steps as a block.",
        { source : ["throttled-step"] }),
    driftUnreadSteps : metric("lag.drift.unread_steps", "counter", "{step}", "DriftLag",
        "The number of throttled steps that were too long for the grid and gave no value, by the reason. During the throttling, no value does not tell that no block occurred: this count tells that a step was not read. A block that ends before the next step of the grid changes no step, so this count does not see it.",
        { mode : ["option-off", "too-short", "refused", "no-grid"], page : ["unchanged", "changed", "not-read"] }),
    driftThrottleStarts : metric("lag.drift.throttle_starts", "counter", "{start}", "DriftLag",
        "The number of times that DriftLag found throttled timers on a visible page. The attribute page is unchanged when no change was seen for 30 s or more (the document, animations, scroll and media). In Safari on macOS, such a page can get the grid of 1 s. It is changed after a more recent change, and not-read with no change clock.",
        { page : ["unchanged", "changed", "not-read"] }),
    driftBaseline : metric("lag.drift.baseline", "histogram", "s", "DriftLag",
        "The idle duration of one timer step: the mean of the recent steps that are not blocks. An increase needs a probe that shows an idle thread. It is the timer granularity of the browser and the operating system. DriftLag subtracts it."),
    macrotask : metric("lag.macrotask.delay", "histogram", "s", "MacrotaskLag",
        "The time that a zero-delay timeout waits in the task queue. The monitor measures one sample every 5 seconds."),

    samplesDiscarded : metric("lag.samples.discarded", "counter", "{sample}", "MeasurementConditions",
        "The number of samples that a monitor did not record because the measurement window was not valid.",
        { reason : ["hidden", "frozen", "suspend"] }),
    stalls : metric("lag.stalls", "counter", "{stall}", "MeasurementConditions",
        "The number of stall episodes: very long samples (5000 ms or more) of all monitors whose windows overlap count as one episode. A hang has no evidence of a suspend. A suspend has evidence that the system stopped.",
        { kind : ["hang", "suspend"] }),
    stallDuration : metric("lag.stall.duration", "histogram", "s", "MeasurementConditions",
        "The duration of each stall episode: its longest sample.",
        { kind : ["hang", "suspend"] }),

    workerMainBlock : metric("lag.worker.main_block", "histogram", "s", "WorkerLagMonitor",
        "The time that a worker heartbeat waited for the main thread. This is main-thread blocking, measured from outside the main thread."),
    workerSelfLag : metric("lag.worker.self_lag", "histogram", "s", "WorkerLagMonitor",
        "The lateness of the heartbeat timer of the worker. A high value shows that the worker itself did not operate."),
    workerClockOffset : metric("lag.worker.clock_offset", "histogram", "s", "WorkerLagMonitor",
        "The absolute offset between the worker clock and the main-thread clock, from the clock synchronization exchange."),
    hangs : metric("lag.main_thread.hangs", "counter", "{hang}", "WorkerLagMonitor",
        "The number of main-thread hangs that the worker detected. In a hang, the main thread does not acknowledge heartbeats. The outcome `abandoned` means that the page closed or crashed during the hang. The next page of the origin reports it from the hang journal. Another open page of the origin, or the page itself at its close, can also report it (PeerHangWatch).",
        { outcome : ["ended", "abandoned"] }),
    hangDuration : metric("lag.main_thread.hang.duration", "histogram", "s", "WorkerLagMonitor",
        "The duration of each main-thread hang. For an abandoned hang, the duration until the worker saw the hang for the last time. Without a record of the worker, it is the duration from the last heartbeat of the page to its end.",
        { outcome : ["ended", "abandoned"] }),

    loafBlocking : metric("lag.loaf.blocking", "histogram", "s", "LongAnimationFrameMonitor",
        "The blocking duration of each long animation frame."),
    loafDuration : metric("lag.loaf.duration", "histogram", "s", "LongAnimationFrameMonitor",
        "The total duration of each long animation frame."),

    eventDuration : metric("lag.event.duration", "histogram", "s", "EventTimingMonitor",
        "The duration of each interaction event of 16 ms or more, from input to the next paint.",
        { interaction : INTERACTION_TYPES }),
    eventInputDelay : metric("lag.event.input_delay", "histogram", "s", "EventTimingMonitor",
        "The time from the input to the start of the event handlers.",
        { interaction : INTERACTION_TYPES }),
    eventProcessing : metric("lag.event.processing", "histogram", "s", "EventTimingMonitor",
        "The time that the event handlers used to process the event.",
        { interaction : INTERACTION_TYPES }),
    eventPresentationDelay : metric("lag.event.presentation_delay", "histogram", "s", "EventTimingMonitor",
        "The time from the end of the event handlers to the next paint.",
        { interaction : INTERACTION_TYPES }),

    layoutShift : metric("lag.layout_shift.score", "histogram", "1", "LayoutShiftMonitor",
        "The score of each layout shift that did not follow user input."),

    vitalInp : metric("lag.web_vital.inp", "histogram", "s", "PageViewVitals",
        "Interaction to Next Paint (INP) for each page view.",
        { navigation_type : NAVIGATION_TYPES }),
    vitalCls : metric("lag.web_vital.cls", "histogram", "1", "PageViewVitals",
        "Cumulative Layout Shift (CLS) for each page view, in browsers that have layout-shift entries.",
        { navigation_type : NAVIGATION_TYPES }),
    vitalLcp : metric("lag.web_vital.lcp", "histogram", "s", "PageViewVitals",
        "Largest Contentful Paint (LCP) for each page view.",
        { navigation_type : NAVIGATION_TYPES }),
    vitalFcp : metric("lag.web_vital.fcp", "histogram", "s", "PageViewVitals",
        "First Contentful Paint (FCP) for each page view.",
        { navigation_type : NAVIGATION_TYPES }),
    vitalTtfb : metric("lag.web_vital.ttfb", "histogram", "s", "PageViewVitals",
        "Time to First Byte (TTFB) for each page view. A restore from the back/forward cache and a soft navigation have no network response and get 0, as in web-vitals. A page without a navigation entry gets no value.",
        { navigation_type : NAVIGATION_TYPES }),

    frameDelta : metric("lag.frame.delta", "histogram", "s", "FrameTimingMonitor",
        "The time between two animation frame callbacks."),
    frames : metric("lag.frames", "counter", "{frame}", "FrameTimingMonitor",
        "The number of delivered frames and the estimated number of dropped frames.",
        { outcome : ["delivered", "dropped"] }),

    idleTimeRemaining : metric("lag.idle.time_remaining", "histogram", "s", "IdleAvailabilityMonitor",
        "The idle time that was available when an idle callback started."),
    idleGap : metric("lag.idle.gap", "histogram", "s", "IdleAvailabilityMonitor",
        "The time between two idle callbacks."),
    idleCallbacks : metric("lag.idle.callbacks", "counter", "{callback}", "IdleAvailabilityMonitor",
        "The number of idle callbacks. A callback that timed out started because no idle period came before its timeout.",
        { timed_out : ["true", "false"] }),

    schedulingMicrotask : metric("lag.scheduling.microtask", "histogram", "s", "SchedulingFairnessMonitor",
        "The latency of a queueMicrotask callback. This value stays near 0 and is a baseline."),
    schedulingMacrotask : metric("lag.scheduling.macrotask", "histogram", "s", "SchedulingFairnessMonitor",
        "The latency of a zero-delay timeout."),
    schedulingMessageChannel : metric("lag.scheduling.message_channel", "histogram", "s", "SchedulingFairnessMonitor",
        "The latency of a MessageChannel message."),

    memoryUsed : metric("lag.memory.used", "histogram", "By", "MemoryMonitor",
        "The used heap memory of each sample.",
        { source : ["modern", "legacy"] }),
    memoryUsage : metric("lag.memory.usage", "histogram", "1", "MemoryMonitor",
        "The used heap divided by the heap limit. Only the legacy source supplies the limit."),

    pressureState : metric("lag.pressure.state", "histogram", "1", "ComputePressureMonitor",
        "The compute pressure state of each record: 0 nominal, 1 fair, 2 serious, 3 critical.",
        { source : PRESSURE_SOURCES }, HISTOGRAM_BOUNDARIES.ordinal),

    gcEvents : metric("lag.gc.events", "counter", "{gc}", "GCSignalDetector",
        "The number of garbage collections that the detector saw."),

    lifecycleTransitions : metric("lag.lifecycle.transitions", "counter", "{transition}", "LifecycleStateMachine",
        "The number of page lifecycle transitions. A restore from the back/forward cache always counts, with the trigger pageshow, also when the state does not change (Chromium makes the page visible before pageshow).",
        {
            from : LIFECYCLE_STATES,
            to : LIFECYCLE_STATES,
            trigger : ["focus", "blur", "visibilitychange", "freeze", "resume", "pagehide", "pageshow"],
        }),

    timerCalibrations : metric("lag.timer.calibrations", "counter", "{calibration}", "TimerThrottleDetector",
        "The number of timer calibration rounds. A throttled round shows that the browser slowed the timers.",
        { throttled : ["true", "false"] }),

    clockResolution : metric("lag.clock.resolution", "histogram", "s", "ClockReliabilityChecker",
        "The resolution of performance.now(). The checker measures it one time for each page."),
    clockSkew : metric("lag.clock.skew", "histogram", "s", "ClockDriftMonitor",
        "The absolute difference between Date.now() and the absolute monotonic clock (timeOrigin from the start plus performance.now())."),
    clockJumps : metric("lag.clock.jumps", "counter", "{jump}", "ClockDriftMonitor",
        "The number of discontinuities between the wall clock and the monotonic clock: a suspend (the monotonic clock stopped while the device slept) or a step of the system clock.",
        { direction : ["forward", "backward"], kind : ["suspend", "step"] }),

    browserReports : metric("lag.browser_reports", "counter", "{report}", "BrowserReportMonitor",
        "The number of reports from the Reporting API, for example interventions and deprecations.",
        { type : ["intervention", "deprecation"] }),

    livenessBlock : metric("lag.liveness.block", "histogram", "s", "SharedLivenessMonitor",
        "The duration of each main-thread block that a worker saw through shared memory."),

    longCallbackDuration : metric("lag.long_callback.duration", "histogram", "s", "LongCallbackMonitor",
        "The duration of each long callback that the callback hook of async-browser-context measured (50 ms or more by default): a timer, a promise reaction, an event listener, an observer, a stream method, a lock callback, an animation frame callback or the step of an async function after an await. A callback that a long callback starts synchronously is in both durations. Only with the add-on @mark1russell7/lag/async-context.",
        { source_kind : CALLBACK_SOURCE_KINDS }),

    eventLoopBlocks : metric("lag.event_loop.blocks", "counter", "{block}", "recordEventLoop",
        "The number of blocks of the event loop of Node.js: the long tasks of a service. A block is a gap between two ticks of the timer of the watch that is longer than the limit (50 ms by default). Only with the entry @mark1russell7/lag/node."),
    eventLoopBlockDuration : metric("lag.event_loop.block.duration", "histogram", "s", "recordEventLoop",
        "The duration of each block of the event loop of Node.js, in seconds: the gap between the two ticks of the timer around it. A block of d s gives a value from d to d plus the resolution (10 ms by default). Only with the entry @mark1russell7/lag/node."),
};

export const METRIC_CATALOG : readonly MetricDefinition[] = Object.values(METRICS);

export type EventDefinition = {
    name : string;
    /** The monitor that emits the event. */
    monitor : string;
    description : string;
    /** The attribute names of the event. */
    attributes : readonly string[];
};

export type EventKey =
    | "webVital"
    | "hang"
    | "clockJump"
    | "longAnimationFrame"
    | "browserReport"
    | "stall"
    | "lifecycleTransition"
    | "pageViewStart"
    | "pressureChange"
    | "longCallback";

/**
 * Events carry the details that metrics must not carry: IDs, URLs, CSS
 * selectors and script names. The `browser.web_vital` event follows the
 * OpenTelemetry semantic conventions for browsers. `setupAllMonitors` adds
 * `lag.page_view.id`, the ID of the current page view, to each event.
 *
 * Each event has the time of its occurrence (`EventOptions.time`). For an
 * event with a duration, it is the start. Thus a chart can show the events
 * at the times of the metric values. The OTel event sink can add
 * `lag.event.time` (refer to `createOtelEventSink`).
 */
export const EVENTS : Readonly<Record<EventKey, EventDefinition>> = {
    webVital : {
        name : "browser.web_vital",
        monitor : "PageViewVitals",
        description : "One value of one Core Web Vital for one page view, with attribution. The attribute names agree with the OpenTelemetry semantic conventions (v1.44).",
        attributes : [
            "browser.web_vital.name",
            "browser.web_vital.value",
            "browser.web_vital.delta",
            "browser.web_vital.id",
            "browser.web_vital.rating",
            "browser.web_vital.navigation_type",
            "lag.page_view.id",
            "lag.page_view.url",
            "lag.web_vital.*",
        ],
    },
    hang : {
        name : "lag.main_thread.hang",
        monitor : "WorkerLagMonitor",
        description : "A main-thread hang that the worker detected. The worker sends the start itself, because the main thread cannot. The phase `abandoned` means that the page closed or crashed during the hang. It comes from the next page (`lag.hang.source: journal`), from another open page of the origin (`lag.hang.source: peer`), or from the page itself at its close (`lag.hang.source: self`).",
        attributes : ["phase", "duration_ms", "lag.hang.page_id", "lag.hang.source", "lag.page_view.id"],
    },
    clockJump : {
        name : "lag.clock.jump",
        monitor : "ClockDriftMonitor",
        description : "A discontinuity between the wall clock and the monotonic clock, with its classification as a suspend or a step.",
        attributes : ["direction", "kind", "magnitude_ms", "skew_ms", "lateness_ms", "lag.page_view.id"],
    },
    longAnimationFrame : {
        name : "lag.long_animation_frame",
        monitor : "LongAnimationFrameMonitor",
        description : "A long animation frame above the attribution threshold, with the script that blocked it most.",
        attributes : ["duration_ms", "blocking_duration_ms", "script.invoker", "script.invoker_type", "script.source_url", "script.duration_ms", "lag.page_view.id"],
    },
    browserReport : {
        name : "lag.browser_report",
        monitor : "BrowserReportMonitor",
        description : "One report from the Reporting API.",
        attributes : ["type", "id", "message", "source_file", "line_number", "lag.page_view.id"],
    },
    stall : {
        name : "lag.stall",
        monitor : "MeasurementConditions",
        description : "One stall episode, with its classification as a hang or a suspend and its longest sample. The time is the start of the episode.",
        attributes : ["kind", "duration_ms", "lag.page_view.id"],
    },
    lifecycleTransition : {
        name : "lag.lifecycle.transition",
        monitor : "LifecycleStateMachine",
        description : "One transition of the lifecycle state of the page, with the browser event that caused it. A restore from the back/forward cache gives a transition also when the state does not change.",
        attributes : ["from", "to", "trigger", "lag.page_view.id"],
    },
    pageViewStart : {
        name : "lag.page_view.start",
        monitor : "PageViewVitals",
        description : "The start of one page view: the load, a restore from the back/forward cache, or a soft navigation. The time is the start of the view. With a span sink, the event has the identity of the sampled span of the view, thus a dashboard can link the view to its trace.",
        attributes : ["navigation_type", "lag.page_view.id", "lag.page_view.url", "lag.page_view.previous_id", "lag.page_view.trace_id", "lag.page_view.span_id"],
    },
    pressureChange : {
        name : "lag.pressure.change",
        monitor : "ComputePressureMonitor",
        description : "One change of the compute pressure state of one source. The first record of a source is a change from no state.",
        attributes : ["source", "state", "previous_state", "lag.page_view.id"],
    },
    longCallback : {
        name : "lag.long_callback",
        monitor : "LongCallbackMonitor",
        description : "One long callback (50 ms or more by default), with its name, the API that started it, the source kind and the operation of its context. It names the code that blocked the main thread also in Firefox and Safari, which have no Long Animation Frames. Only with the add-on @mark1russell7/lag/async-context. The time is the start of the callback.",
        attributes : ["duration_ms", "callback.name", "callback.source", "source_kind", "operation", "lag.page_view.id"],
    },
};

export const EVENT_CATALOG : readonly EventDefinition[] = Object.values(EVENTS);

/** The definition of one span of the monitors. */
export type SpanDefinition = {
    name : string;
    monitor : string;
    description : string;
    /** The attribute names of the span. */
    attributes : readonly string[];
};

export type SpanKey = "pageView" | "hang" | "stall" | "longAnimationFrame" | "hidden" | "frozen" | "longCallback";

/**
 * The spans of the monitors (refer to `SpanSink`): the periods that they
 * measure, with the real start and end. Each page view is a trace. The other
 * spans are in the span of their page view. A hang that another page
 * reports is in the trace of the page that hung.
 */
export const SPANS : Readonly<Record<SpanKey, SpanDefinition>> = {
    pageView : {
        name : "lag.page_view",
        monitor : "PageViewVitals",
        description : "One page view, from its start to the first time that the page is hidden in the view, or to its final report. It has the values of the Web Vitals at its end. The root of the trace of the view.",
        attributes : ["lag.page_view.id", "navigation_type", "lag.page_view.url", "lag.web_vital.*"],
    },
    hang : {
        name : "lag.main_thread.hang",
        monitor : "WorkerLagMonitor",
        description : "A main-thread hang, from its start to its end. An abandoned hang is in the page view of the page that hung, when its record has the identity of that span. Then it has a link to the page view of the page that reported it.",
        attributes : ["phase", "duration_ms", "lag.hang.page_id", "lag.hang.source"],
    },
    stall : {
        name : "lag.stall",
        monitor : "MeasurementConditions",
        description : "One stall episode, from the start of its first window to the end of its longest sample.",
        attributes : ["kind", "duration_ms"],
    },
    longAnimationFrame : {
        name : "lag.long_animation_frame",
        monitor : "LongAnimationFrameMonitor",
        description : "A long animation frame above the attribution threshold, with the script that blocked it most.",
        attributes : ["duration_ms", "blocking_duration_ms", "script.invoker", "script.invoker_type", "script.source_url", "script.duration_ms"],
    },
    hidden : {
        name : "lag.page.hidden",
        monitor : "LifecycleStateMachine",
        description : "A period in which the page was hidden, from the transition to hidden to the next transition.",
        attributes : ["trigger"],
    },
    frozen : {
        name : "lag.page.frozen",
        monitor : "LifecycleStateMachine",
        description : "A period in which the browser froze the page or kept it in the back/forward cache, to the next transition.",
        attributes : ["trigger"],
    },
    longCallback : {
        name : "lag.long_callback",
        monitor : "LongCallbackMonitor",
        description : "One long callback (50 ms or more by default), from its start to its end, with its name, its source and its operation. Only with the add-on @mark1russell7/lag/async-context.",
        attributes : ["duration_ms", "callback.name", "callback.source", "source_kind", "operation"],
    },
};

export const SPAN_CATALOG : readonly SpanDefinition[] = Object.values(SPANS);

function assertKind(definition : MetricDefinition, kind : MetricKind) : void {
    if (definition.kind !== kind) {
        throw new Error(`${definition.name} is a ${definition.kind}, not a ${kind}.`);
    }
}

/**
 * This function makes the histogram that `definition` describes. It throws
 * an error if the definition is not a histogram.
 */
export function createHistogram<A extends Attributes = Attributes>(meter : Meter, definition : MetricDefinition) : Histogram<A> {
    assertKind(definition, "histogram");
    const options : InstrumentOptions = { unit : definition.unit, description : definition.description };
    // A copy: the SDK keeps the array, and the catalog must not change
    if (definition.advice) options.advice = { explicitBucketBoundaries : [...definition.advice.explicitBucketBoundaries] };
    return meter.createHistogram<A>(definition.name, options);
}

/**
 * This function makes the counter that `definition` describes. It throws an
 * error if the definition is not a counter.
 */
export function createCounter<A extends Attributes = Attributes>(meter : Meter, definition : MetricDefinition) : Counter<A> {
    assertKind(definition, "counter");
    return meter.createCounter<A>(definition.name, { unit : definition.unit, description : definition.description });
}
