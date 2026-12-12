import type { AbsoluteClockDeps, CoreDeps, EventDeps, ObserverDeps, PerformanceDeps, SpanDeps } from "../dep-groups.js";
import type { MonitorHandle } from "../monitor-handle.js";
import { LongAnimationFrameMonitor } from "../LongAnimationFrameMonitor.js";
import { EVENTS, METRICS, SPANS, createHistogram } from "../metric-catalog.js";
import { RateLimiter, stripUrlParameters } from "../rate-limiter.js";
import { createHandle, eventClock, occurredAt, recordSpan } from "./shared.js";

/** Frames that block at least this long get an attribution event. */
const ATTRIBUTION_THRESHOLD_MS = 150;
const MAX_EVENTS_PER_MINUTE = 10;

/**
 * This function removes the query string and the fragment from each URL in
 * an invoker. For `classic-script` and `module-script`, the invoker is the
 * URL of the script. An `event-listener` invoker of an element without an ID
 * contains the `src` attribute, for example `IMG[src=https://shop.example/a.png].onload`.
 */
function stripInvokerUrl(invoker : string, invokerType : string) : string {
    if (invokerType === "classic-script" || invokerType === "module-script") return stripUrlParameters(invoker);
    return invoker.replace(/\[src=([^\]]*)\]/, (_match, url : string) => `[src=${stripUrlParameters(url)}]`);
}

/**
 * This factory makes a `LongAnimationFrameMonitor` that records into two
 * histograms (`lag.long_animation_frame.blocking_duration` and
 * `lag.long_animation_frame.duration`).
 *
 * With `deps.events`, a frame that blocks for 150 ms or more also emits a
 * `lag.long_animation_frame` event that names the longest script. The time
 * of the event is the start of the frame. The factory sends no more than 10
 * events each minute. The URLs in the event have no query string and no
 * fragment.
 */
export function createInstrumentedLoaf(
    deps : CoreDeps & ObserverDeps & Partial<EventDeps> & Partial<SpanDeps> & Partial<AbsoluteClockDeps> & Partial<PerformanceDeps>,
) : MonitorHandle<LongAnimationFrameMonitor> {
    return createHandle("loaf", deps.logger, () => {
        const blockingHist = createHistogram(deps.meter, METRICS.loafBlocking);
        const durationHist = createHistogram(deps.meter, METRICS.loafDuration);
        const limiter = new RateLimiter(deps.clock, MAX_EVENTS_PER_MINUTE, 60_000);
        const clock = eventClock(deps);

        const monitor = new LongAnimationFrameMonitor(
            (entry) => {
                blockingHist.record(entry.blockingDuration / 1000);
                durationHist.record(entry.duration / 1000);
                if ((deps.events || deps.spans) && entry.blockingDuration >= ATTRIBUTION_THRESHOLD_MS && limiter.tryAcquire()) {
                    const script = entry.topScript;
                    const attributes = {
                        duration_ms : entry.duration,
                        blocking_duration_ms : entry.blockingDuration,
                        ...(script ? {
                            "script.invoker" : stripInvokerUrl(script.invoker, script.invokerType),
                            "script.invoker_type" : script.invokerType,
                            "script.source_url" : stripUrlParameters(script.sourceURL),
                            "script.duration_ms" : script.duration,
                        } : {}),
                    };
                    const options = occurredAt(clock, entry.startTime);
                    deps.events?.emit(EVENTS.longAnimationFrame.name, attributes, options);
                    if (options.time !== undefined) recordSpan(deps, SPANS.longAnimationFrame.name, options.time, options.time + entry.duration, attributes);
                }
            },
            deps.logger,
            deps.PerformanceObserver,
        );

        return { monitor, stop : () => monitor.stop() };
    });
}
