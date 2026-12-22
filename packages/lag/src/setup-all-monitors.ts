/**
 * This module is the unified setup. It controls the monitor registry with
 * these steps:
 *
 * 1. Make a `MonitorRegistry`.
 * 2. Make the lifecycle state machine, the page-view vitals and the
 *    measurement conditions. The current page view gives its ID to every
 *    event. All timer-driven monitors share the measurement conditions.
 * 3. Add the instrumented factories to the registry. The setup adds a
 *    factory only if its capability dependencies are present.
 * 4. Give the handles, a `stop()` that stops the full registry, and a
 *    `flush()`.
 */

import type {
    CoreDeps,
    TimerDeps,
    LifecycleDeps,
    ObserverDeps,
    FrameDeps,
    ViewportDeps,
    IdleDeps,
    SchedulingDeps,
    MemoryDeps,
    PressureDeps,
    GCDeps,
    WorkerMonitorDeps,
    PerformanceDeps,
    WallClockDeps,
    EventDeps,
    ReportingDeps,
    SharedMemoryDeps,
    PageDeps,
    PageChangeDeps,
    AbsoluteClockDeps,
    CrashReportDeps,
    PeerDeps,
    SpanDeps,
} from "./dep-groups.js";
import { withEventContext, type EventAttributes, type EventSink } from "./events.js";
import { createAbsoluteClock } from "./absolute-clock.js";
import { LIVENESS_BUFFER_BYTES, beatingSetTimeout, createLivenessBeacon } from "./shared-liveness.js";
import { MonitorRegistry } from "./monitor-registry.js";
import type { MonitorHandle } from "./monitor-handle.js";
import { createMeasurementConditions, type MeasurementConditions, type StallKind } from "./measurement-conditions.js";
import { EVENTS, METRICS, SPANS, createCounter, createHistogram, secondsOf } from "./metric-catalog.js";
import { occurredAtClockTime, recordSpan } from "./instrumented/shared.js";
import { createPageViewSpans } from "./instrumented/page-view-spans.js";

// Monitor class types (for typed accessors on AllMonitorHandles)
import type { DriftLag } from "./DriftLag.js";
import type { MacrotaskLag } from "./MacrotaskLag.js";
import type { LongAnimationFrameMonitor } from "./LongAnimationFrameMonitor.js";
import type { EventTimingMonitor } from "./EventTimingMonitor.js";
import type { LayoutShiftMonitor } from "./LayoutShiftMonitor.js";
import type { FrameTimingMonitor } from "./FrameTimingMonitor.js";
import type { IdleAvailabilityMonitor } from "./IdleAvailabilityMonitor.js";
import type { SchedulingFairnessMonitor } from "./SchedulingFairnessMonitor.js";
import type { MemoryMonitor } from "./MemoryMonitor.js";
import type { WorkerLagMonitor } from "./WorkerLagMonitor.js";
import type { ComputePressureMonitor } from "./ComputePressureMonitor.js";
import type { GCSignalDetector } from "./GCSignalDetector.js";
import type { LifecycleStateMachine } from "./LifecycleStateMachine.js";
import type { TimerThrottleDetector } from "./TimerThrottleDetector.js";
import type { ClockReliabilityChecker } from "./ClockReliabilityChecker.js";
import type { ClockDriftMonitor } from "./ClockDriftMonitor.js";
import type { BrowserReportMonitor } from "./BrowserReportMonitor.js";
import type { SharedLivenessMonitor } from "./SharedLivenessMonitor.js";
import type { PeerHangWatch } from "./PeerHangWatch.js";
import type { PageViewVitals } from "./vitals/PageViewVitals.js";

import {
    createInstrumentedDriftLag,
    createInstrumentedMacrotaskLag,
    createInstrumentedLoaf,
    createInstrumentedEventTiming,
    createInstrumentedLayoutShift,
    createInstrumentedFrameTiming,
    createInstrumentedIdleAvailability,
    createInstrumentedSchedulingFairness,
    createInstrumentedMemory,
    createInstrumentedWorkerLag,
    createInstrumentedComputePressure,
    createInstrumentedGCSignal,
    createInstrumentedLifecycle,
    createInstrumentedThrottleDetector,
    createInstrumentedClockReliability,
    createInstrumentedClockDrift,
    createInstrumentedBrowserReports,
    createInstrumentedSharedLiveness,
    createInstrumentedPeerHangWatch,
    createInstrumentedPageViewVitals,
    createInstrumentedPageViewContext,
} from "./instrumented/index.js";
import type { PageViewContext } from "./instrumented/page-view-context.js";
import { createRandomId } from "./random-id.js";

/**
 * All dependencies of `setupAllMonitors`.
 *
 * These groups are necessary: `CoreDeps` (the logger, the clock and the
 * meter), `TimerDeps` and `LifecycleDeps`. All other groups are optional.
 * When an optional group is present, the setup enables the monitors that
 * use it.
 */
export type AllMonitorDeps =
    & CoreDeps
    & TimerDeps
    & LifecycleDeps
    & Partial<ObserverDeps>
    & Partial<FrameDeps>
    & Partial<ViewportDeps>
    & Partial<IdleDeps>
    & Partial<SchedulingDeps>
    & Partial<MemoryDeps>
    & Partial<PressureDeps>
    & Partial<GCDeps>
    & Partial<WorkerMonitorDeps>
    & Partial<PerformanceDeps>
    & Partial<WallClockDeps>
    & {
        /** With `true`, a long step of throttled timers can give a DriftLag value, with a mark. The default is `false`. */
        readonly recordThrottledSteps? : boolean;
    }
    & Partial<EventDeps>
    & Partial<ReportingDeps>
    & Partial<SharedMemoryDeps>
    & Partial<PageDeps>
    & Partial<PageChangeDeps>
    & Partial<AbsoluteClockDeps>
    & Partial<CrashReportDeps>
    & Partial<PeerDeps>
    & Partial<Pick<SpanDeps, "spans">>;

/**
 * The dependencies that `setupAllMonitors` gives to its monitors. They are
 * the dependencies of the app and the parts that the setup makes. These parts
 * are the event sink with the page-view ID, the absolute clock, the page-view
 * spans and the page ID.
 */
export type SetupDeps = AllMonitorDeps & Partial<SpanDeps>;

/**
 * A function that makes a monitor from the dependencies of the setup, for
 * `AllMonitorHandles.add()`. An instrumented factory of the package fits, for
 * example `(deps) => createInstrumentedLongCallbacks({ ...deps, addCallbackHook })`.
 */
export type MonitorFactory<T> = (deps : SetupDeps) => MonitorHandle<T>;

/**
 * The handles that `setupAllMonitors` gives.
 *
 * The `registry` is the source of truth. The typed getters let a consumer
 * get one monitor by its name. A getter gives `undefined` if the setup did
 * not register the monitor because a dependency is missing. It also gives
 * `undefined` if the construction of the monitor failed.
 */
export type AllMonitorHandles = {
    /** The registry of all handles that the setup made. Use `registry.get(name)` to find a handle. */
    readonly registry : MonitorRegistry;

    /** This method stops all registered monitors in LIFO order. */
    stop() : void;

    /**
     * This method records the values that the monitors keep until a
     * checkpoint (the page-view vitals). Connect it to the "before flush"
     * hook of the exporter. Then the final export of a page contains these
     * values, also when the exporter gets the `pagehide` event before the
     * monitors.
     *
     * Give it the browser event that started the flush, for example the
     * `pagehide` event of otel-ts (`onBeforeFlush((cause) =>
     * monitors.flush(cause.event))`). The lifecycle state machine then
     * handles that event first. Thus the transition to `terminated`, its
     * event, and the own hang report of the peer hang watch go into the
     * final export too.
     */
    flush(event? : unknown) : void;

    /**
     * This method makes a monitor with `factory` and the dependencies of the
     * setup, and adds its handle to the registry. Thus `stop()` stops it with
     * the other monitors. Use it for a monitor that is not in the setup, for
     * example the long callbacks of `@mark1russell7/lag/async-context`
     * (`setupLongCallbacks`). The method gives the handle.
     */
    add<T>(factory : MonitorFactory<T>) : MonitorHandle<T>;

    // Typed accessors — each is lazy via getter so they stay in sync with the registry
    readonly conditions : MeasurementConditions | undefined;
    readonly vitals : PageViewVitals | undefined;
    readonly driftLag : DriftLag | undefined;
    readonly macrotaskLag : MacrotaskLag | undefined;
    readonly lifecycleStateMachine : LifecycleStateMachine | undefined;
    readonly loafMonitor : LongAnimationFrameMonitor | undefined;
    readonly eventTimingMonitor : EventTimingMonitor | undefined;
    readonly layoutShiftMonitor : LayoutShiftMonitor | undefined;
    readonly frameMonitor : FrameTimingMonitor | undefined;
    readonly idleMonitor : IdleAvailabilityMonitor | undefined;
    readonly schedulingMonitor : SchedulingFairnessMonitor | undefined;
    readonly memoryMonitor : MemoryMonitor | undefined;
    readonly workerMonitor : WorkerLagMonitor | undefined;
    readonly pressureMonitor : ComputePressureMonitor | undefined;
    readonly gcSignal : GCSignalDetector | undefined;
    readonly throttleDetector : TimerThrottleDetector | undefined;
    readonly clockChecker : ClockReliabilityChecker | undefined;
    readonly clockDrift : ClockDriftMonitor | undefined;
    readonly browserReports : BrowserReportMonitor | undefined;
    readonly sharedLiveness : SharedLivenessMonitor | undefined;
    readonly peerHangWatch : PeerHangWatch | undefined;
    readonly pageViewContext : PageViewContext | undefined;
};

/**
 * An event sink that calls `onEnded` for each `lag.main_thread.hang` event
 * of the phase `ended`, and gives each event to `sink`, if there is one.
 */
function observeHangEnds(sink : EventSink | undefined, onEnded : () => void) : EventSink {
    return {
        emit : (name, attributes, ...options) => {
            if (name === EVENTS.hang.name && attributes["phase"] === "ended") onEnded();
            sink?.emit(name, attributes, ...options);
        },
    };
}

function monitorOf<T>(registry : MonitorRegistry, name : string) : T | undefined {
    return registry.get<T>(name)?.monitor;
}

/**
 * This function makes the measurement conditions. They count the discarded
 * samples and the stalls, record the duration of each stall, and emit a
 * `lag.stall` event for each stall.
 */
function createConditions(deps : AllMonitorDeps, lifecycle : LifecycleStateMachine | undefined) : MeasurementConditions {
    const discarded = createCounter<{ reason : string }>(deps.meter, METRICS.samplesDiscarded);
    const stalls = createCounter<{ kind : StallKind }>(deps.meter, METRICS.stalls);
    const stallDuration = createHistogram<{ kind : StallKind }>(deps.meter, METRICS.stallDuration);
    return createMeasurementConditions({
        clock : deps.clock,
        setTimeoutFn : deps.setTimeoutFn,
        clearTimeoutFn : deps.clearTimeoutFn,
        ...(lifecycle ? { lifecycle } : {}),
        ...(deps.frameViewport ? { viewport : deps.frameViewport } : {}),
        onDiscard : (reason) => discarded.add(1, { reason }),
        onStall : (kind, valueMs, startTime) => {
            stalls.add(1, { kind });
            stallDuration.record(secondsOf(valueMs), { kind });
            const options = occurredAtClockTime(deps.absoluteClock, deps.clock, startTime);
            deps.events?.emit(EVENTS.stall.name, { kind, duration_ms : valueMs }, options);
            if (options.time !== undefined) recordSpan(deps, SPANS.stall.name, options.time, options.time + valueMs, { kind, duration_ms : valueMs });
        },
    });
}

export function setupAllMonitors(rootDeps : AllMonitorDeps) : AllMonitorHandles {
    const registry = new MonitorRegistry();

    // One absolute clock for the page: it reads `timeOrigin` only one time. The times of all events come from it.
    const absoluteClock = rootDeps.performance ? createAbsoluteClock(rootDeps.performance) : undefined;
    // Every event gets the ID of the current page view. The context reads the vitals at each event:
    // the vitals start after the lifecycle, but the lifecycle emits events too.
    let vitals : PageViewVitals | undefined;
    const events = rootDeps.events
        ? withEventContext(rootDeps.events, () : EventAttributes => vitals ? { "lag.page_view.id" : vitals.getView().id } : {})
        : undefined;
    // With a span sink: one trace for each page view. The other spans are in the span of their view.
    const pageViewSpans = rootDeps.spans ? createPageViewSpans(rootDeps.spans, absoluteClock) : undefined;
    const deps : SetupDeps = {
        ...rootDeps,
        // One ID for the page instance: the hang journal of the worker and the peer hang watch use it
        pageId : rootDeps.pageId ?? createRandomId(),
        ...(events ? { events } : {}),
        ...(absoluteClock ? { absoluteClock } : {}),
        ...(pageViewSpans ? { pageViewSpans } : {}),
    };

    // 1. Lifecycle first: registered first, so the LIFO teardown stops it last
    const lifecycle = registry.add(createInstrumentedLifecycle(deps)).monitor;

    // 2. Page-view vitals
    vitals = deps.PerformanceObserver && lifecycle
        ? registry.add(createInstrumentedPageViewVitals({ ...deps, PerformanceObserver : deps.PerformanceObserver }, lifecycle)).monitor
        : undefined;

    // 3. Measurement conditions, shared by the timer-driven monitors
    const conditions = createConditions(deps, lifecycle);
    registry.add({ name : "measurement-conditions", monitor : conditions, stop : () => conditions.dispose() });

    // 4. Timer-based lag. With shared memory and a worker, every DriftLag
    //    timer callback also beats the liveness counter that the worker reads.
    const livenessBuffer = deps.SharedArrayBuffer && deps.worker
        ? new deps.SharedArrayBuffer(LIVENESS_BUFFER_BYTES)
        : undefined;
    const driftDeps = livenessBuffer
        ? { ...deps, setTimeoutFn : beatingSetTimeout(deps.setTimeoutFn, createLivenessBeacon(livenessBuffer)) }
        : deps;
    registry.add(createInstrumentedDriftLag(driftDeps, conditions, deps.recordThrottledSteps ? { recordThrottledSteps : true } : undefined));
    registry.add(createInstrumentedMacrotaskLag(deps, conditions));

    // 5. Throttle detector — always available (pure timer math)
    registry.add(createInstrumentedThrottleDetector(deps));

    // 6. PerformanceObserver monitors
    if (deps.PerformanceObserver) {
        const observerDeps = { ...deps, PerformanceObserver : deps.PerformanceObserver };
        registry.add(createInstrumentedLoaf(observerDeps));
        registry.add(createInstrumentedEventTiming(observerDeps));
        registry.add(createInstrumentedLayoutShift(observerDeps));
    }

    // 7. Frame timing (requestAnimationFrame)
    if (deps.requestAnimationFrame && deps.cancelAnimationFrame) {
        registry.add(createInstrumentedFrameTiming({
            ...deps,
            requestAnimationFrame : deps.requestAnimationFrame,
            cancelAnimationFrame : deps.cancelAnimationFrame,
        }, conditions));
    }

    // 8. Idle availability (requestIdleCallback)
    if (deps.requestIdleCallback && deps.cancelIdleCallback) {
        registry.add(createInstrumentedIdleAvailability({
            ...deps,
            requestIdleCallback : deps.requestIdleCallback,
            cancelIdleCallback : deps.cancelIdleCallback,
        }, conditions));
    }

    // 9. Scheduling fairness (MessageChannel + queueMicrotask)
    if (deps.MessageChannel && deps.queueMicrotask) {
        registry.add(createInstrumentedSchedulingFairness({
            ...deps,
            MessageChannel : deps.MessageChannel,
            queueMicrotask : deps.queueMicrotask,
        }, conditions));
    }

    // 10. Memory sampling
    if (deps.memorySource) {
        registry.add(createInstrumentedMemory({
            ...deps,
            memorySource : deps.memorySource,
        }));
    }

    // 11. Worker ground truth (heartbeat timestamps need performance.timeOrigin). The peer hang watch
    //     learns of each hang that the worker monitor counts, so that the page does not report it again at its close.
    let peerHangWatch : PeerHangWatch | undefined;
    if (deps.worker) {
        if (deps.performance) {
            registry.add(createInstrumentedWorkerLag({
                ...deps,
                worker : deps.worker,
                performance : deps.performance,
                events : observeHangEnds(deps.events, () => peerHangWatch?.noteHangEnded()),
            }, conditions));
        } else {
            deps.logger.log("warn", "Worker lag monitor skipped: it needs `performance` (for timeOrigin).", {
                type : "setupAllMonitors",
            });
        }
    }

    // 12. Shared-memory liveness (cross-origin-isolated pages only)
    if (livenessBuffer && deps.worker) {
        registry.add(createInstrumentedSharedLiveness({ ...deps, worker : deps.worker, livenessBuffer }, conditions));
    }

    // 12b. The open pages of the origin watch each other for hangs (BroadcastChannel + Web Locks)
    if (deps.BroadcastChannel && deps.locks && deps.wallClock && lifecycle) {
        peerHangWatch = registry.add(createInstrumentedPeerHangWatch({
            ...deps,
            BroadcastChannel : deps.BroadcastChannel,
            locks : deps.locks,
            wallClock : deps.wallClock,
        }, lifecycle)).monitor;
    }

    // 13. Compute Pressure API
    if (deps.PressureObserver) {
        registry.add(createInstrumentedComputePressure({
            ...deps,
            PressureObserver : deps.PressureObserver,
        }));
    }

    // 14. Real GC signal via FinalizationRegistry
    if (deps.FinalizationRegistry) {
        registry.add(createInstrumentedGCSignal({
            ...deps,
            FinalizationRegistry : deps.FinalizationRegistry,
        }));
    }

    // 15. Clock reliability (requires performance.now + timeOrigin) and wall-clock drift
    if (deps.performance) {
        registry.add(createInstrumentedClockReliability({
            ...deps,
            performance : deps.performance,
        }));
        if (deps.wallClock) {
            registry.add(createInstrumentedClockDrift({
                ...deps,
                performance : deps.performance,
                wallClock : deps.wallClock,
            }, conditions));
        }
    }

    // 16. Reporting API (interventions, deprecations)
    if (deps.ReportingObserver) {
        registry.add(createInstrumentedBrowserReports({
            ...deps,
            ReportingObserver : deps.ReportingObserver,
        }));
    }

    // 17. The ID of the current page view, for the hang reports of the worker, the heartbeats of the
    //     peer hang watch and the crash reports of the browser
    const receivers = [monitorOf<WorkerLagMonitor>(registry, "worker-lag"), monitorOf<PeerHangWatch>(registry, "peer-hang-watch")]
        .filter(receiver => receiver !== undefined);
    if (vitals && (receivers.length > 0 || deps.crashReport)) {
        registry.add(createInstrumentedPageViewContext(deps, vitals, receivers));
    }

    return {
        registry,
        stop : () => registry.stopAll(),
        flush : (event? : unknown) => {
            if (event !== undefined) lifecycle?.handle(event);
            monitorOf<PageViewVitals>(registry, "page-view-vitals")?.flush();
        },
        add : (factory) => registry.add(factory(deps)),

        get conditions() { return monitorOf<MeasurementConditions>(registry, "measurement-conditions"); },
        get vitals() { return monitorOf<PageViewVitals>(registry, "page-view-vitals"); },
        get driftLag() { return monitorOf<DriftLag>(registry, "drift-lag"); },
        get macrotaskLag() { return monitorOf<MacrotaskLag>(registry, "macrotask-lag"); },
        get lifecycleStateMachine() { return monitorOf<LifecycleStateMachine>(registry, "lifecycle"); },
        get loafMonitor() { return monitorOf<LongAnimationFrameMonitor>(registry, "loaf"); },
        get eventTimingMonitor() { return monitorOf<EventTimingMonitor>(registry, "event-timing"); },
        get layoutShiftMonitor() { return monitorOf<LayoutShiftMonitor>(registry, "layout-shift"); },
        get frameMonitor() { return monitorOf<FrameTimingMonitor>(registry, "frame-timing"); },
        get idleMonitor() { return monitorOf<IdleAvailabilityMonitor>(registry, "idle-availability"); },
        get schedulingMonitor() { return monitorOf<SchedulingFairnessMonitor>(registry, "scheduling-fairness"); },
        get memoryMonitor() { return monitorOf<MemoryMonitor>(registry, "memory"); },
        get workerMonitor() { return monitorOf<WorkerLagMonitor>(registry, "worker-lag"); },
        get pressureMonitor() { return monitorOf<ComputePressureMonitor>(registry, "compute-pressure"); },
        get gcSignal() { return monitorOf<GCSignalDetector>(registry, "gc-signal"); },
        get throttleDetector() { return monitorOf<TimerThrottleDetector>(registry, "throttle-detector"); },
        get clockChecker() { return monitorOf<ClockReliabilityChecker>(registry, "clock-reliability"); },
        get clockDrift() { return monitorOf<ClockDriftMonitor>(registry, "clock-drift"); },
        get browserReports() { return monitorOf<BrowserReportMonitor>(registry, "browser-reports"); },
        get sharedLiveness() { return monitorOf<SharedLivenessMonitor>(registry, "shared-liveness"); },
        get peerHangWatch() { return monitorOf<PeerHangWatch>(registry, "peer-hang-watch"); },
        get pageViewContext() { return monitorOf<PageViewContext>(registry, "page-view-context"); },
    };
}
