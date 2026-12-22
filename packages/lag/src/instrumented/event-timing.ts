import type { CoreDeps, ObserverDeps, PerformanceDeps } from "../dep-groups.js";
import type { MonitorHandle } from "../monitor-handle.js";
import { EventTimingMonitor, interactionType } from "../EventTimingMonitor.js";
import { METRICS, createHistogram, secondsOf } from "../metric-catalog.js";
import { createHandle } from "./shared.js";

type InteractionAttributes = { interaction : ReturnType<typeof interactionType> };

/**
 * This factory makes an `EventTimingMonitor` that records into four
 * histograms. Each interaction event of 16 ms or more adds one sample to
 * each histogram, with the interaction type as an attribute (`pointer`,
 * `keyboard` or `other`).
 *
 * INP for each page view comes from the page-view vitals
 * (`createInstrumentedPageViewVitals`), not from this factory.
 */
export function createInstrumentedEventTiming(
    deps : CoreDeps & ObserverDeps & Partial<PerformanceDeps>,
) : MonitorHandle<EventTimingMonitor> {
    return createHandle("event-timing", deps.logger, () => {
        const durationHist = createHistogram<InteractionAttributes>(deps.meter, METRICS.eventDuration);
        const inputDelayHist = createHistogram<InteractionAttributes>(deps.meter, METRICS.eventInputDelay);
        const processingHist = createHistogram<InteractionAttributes>(deps.meter, METRICS.eventProcessing);
        const presentationHist = createHistogram<InteractionAttributes>(deps.meter, METRICS.eventPresentationDelay);
        const performance = deps.performance;

        const monitor = new EventTimingMonitor(
            (entry) => {
                const attributes = { interaction : interactionType(entry.name) };
                durationHist.record(secondsOf(entry.duration), attributes);
                inputDelayHist.record(secondsOf(Math.max(0, entry.inputDelay)), attributes);
                processingHist.record(secondsOf(Math.max(0, entry.processingDuration)), attributes);
                presentationHist.record(secondsOf(entry.presentationDelay), attributes);
            },
            deps.logger,
            deps.PerformanceObserver,
            performance ? () => performance.interactionCount : undefined,
        );

        return { monitor, stop : () => monitor.stop() };
    });
}
