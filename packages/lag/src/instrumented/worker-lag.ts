import type { AbsoluteClockDeps, CoreDeps, EventDeps, PerformanceDeps, SpanDeps, TimerDeps, WallClockDeps, WorkerMonitorDeps } from "../dep-groups.js";
import { createAbsoluteClock } from "../absolute-clock.js";
import type { MonitorHandle } from "../monitor-handle.js";
import { WorkerLagMonitor } from "../WorkerLagMonitor.js";
import type { MeasurementConditions } from "../measurement-conditions.js";
import { EVENTS, METRICS, createCounter, createHistogram, secondsOf } from "../metric-catalog.js";
import { createHandle, recordHangSpan, validatedRecorder } from "./shared.js";
import { findAbandonedHangs, HANG_JOURNAL_STALE_MS } from "../hang-journal.js";
import { createRandomId } from "../random-id.js";

/**
 * One heartbeat each second. The monitor sees a main-thread block of length
 * B with a probability of approximately min(1, B / 1000 ms). The cost is one
 * small message each second.
 */
const DEFAULT_HEARTBEAT_INTERVAL_MS = 1_000;
const DEFAULT_HANG_THRESHOLD_MS = 5_000;

/**
 * This factory makes a `WorkerLagMonitor` that records into:
 * - `lag.worker.main_block`: how long each heartbeat waited for
 *   the main thread (main-thread blocking, measured from outside it)
 * - `lag.worker.self_lag`: the lateness of the timer of the worker
 * - `lag.worker.clock_offset`: the absolute offset of each clock
 *   synchronization
 * - `lag.main_thread.hangs` and `lag.main_thread.hang.duration`:
 *   the hangs that the worker detected
 *
 * A heartbeat for which the worker itself was late by 5 s or more is
 * evidence of a system suspend. With `conditions`, the factory adds it to the
 * reliability tracker, so the main-thread monitors discard samples that
 * overlap it. With `conditions`, the monitor also pauses while the page is
 * hidden.
 *
 * With `deps.hangJournal`, the factory reads the journal one time at the
 * start. It reports each hang that an earlier page did not survive as a hang
 * with the outcome `abandoned`, and removes its record. Other pages of the
 * origin can read the journal at the same time: the record goes to only one
 * page (`HangJournal.take`).
 *
 * The peer hang watch can report a hang before the journal reader does. With
 * `deps.hangReportMarks`, the factory removes the record of a marked hang,
 * but it does not count the hang again. It also removes the old marks of
 * pages that have no record.
 */
export function createInstrumentedWorkerLag(
    deps : CoreDeps & WorkerMonitorDeps & PerformanceDeps & Partial<AbsoluteClockDeps> & Partial<WallClockDeps> & Pick<TimerDeps, "setTimeoutFn" | "clearTimeoutFn"> & Partial<EventDeps> & Partial<SpanDeps>,
    conditions? : MeasurementConditions,
) : MonitorHandle<WorkerLagMonitor> {
    return createHandle("worker-lag", deps.logger, () => {
        const mainBlockHist = createHistogram(deps.meter, METRICS.workerMainBlock);
        const selfLagHist = createHistogram(deps.meter, METRICS.workerSelfLag);
        const offsetHist = createHistogram(deps.meter, METRICS.workerClockOffset);
        const hangs = createCounter<{ outcome : "ended" | "abandoned" }>(deps.meter, METRICS.hangs);
        const hangDurationHist = createHistogram<{ outcome : "ended" | "abandoned" }>(deps.meter, METRICS.hangDuration);
        const pageId = deps.pageId ?? createRandomId();
        const clock = deps.absoluteClock ?? createAbsoluteClock(deps.performance);
        const recorder = validatedRecorder(conditions, (delay) => mainBlockHist.record(secondsOf(delay)));

        const monitor = new WorkerLagMonitor(
            deps.worker,
            (m) => {
                selfLagHist.record(secondsOf(m.workerSelfLagMs));
                recorder.submit(m.deliveryDelayMs, m.deliveryDelayMs);
            },
            deps.logger,
            clock,
            {
                heartbeatIntervalMs : deps.workerHeartbeatIntervalMs ?? DEFAULT_HEARTBEAT_INTERVAL_MS,
                setTimeoutFn : deps.setTimeoutFn,
                clearTimeoutFn : deps.clearTimeoutFn,
                hang : {
                    thresholdMs : DEFAULT_HANG_THRESHOLD_MS,
                    ...(deps.workerHangReport ? { report : deps.workerHangReport } : {}),
                },
                events : {
                    onSystemStall : (stall) => conditions?.tracker.add(stall.start, stall.end, "suspend"),
                    onHangEnded : (durationMs, startedAt) => {
                        hangs.add(1, { outcome : "ended" });
                        hangDurationHist.record(secondsOf(durationMs), { outcome : "ended" });
                        // The absolute times of the worker and of the page share the Unix epoch
                        deps.events?.emit(EVENTS.hang.name, { phase : "ended", duration_ms : durationMs }, { time : startedAt });
                        recordHangSpan(deps, { startedAt, durationMs, attributes : { phase : "ended", duration_ms : durationMs } });
                    },
                    onClockSync : ({ offsetMs }) => offsetHist.record(secondsOf(Math.abs(offsetMs))),
                },
                // Without a journal on this side, the worker writes none either
                ...(deps.hangJournal ? { pageId } : {}),
            },
        );

        // Hangs that earlier pages of the origin did not survive
        const journal = deps.hangJournal;
        const marks = deps.hangReportMarks;
        let stopped = false;
        if (journal) {
            journal.list().then(async (records) => {
                const wallNow = deps.wallClock?.now() ?? Date.now();
                for (const candidate of findAbandonedHangs(records, wallNow, pageId)) {
                    if (stopped) return;
                    // An error for one record does not stop the other records or the removal of the old marks
                    try {
                        const record = await journal.take(candidate.pageId, wallNow - HANG_JOURNAL_STALE_MS);
                        if (!record) continue;
                        if (stopped) {
                            // Keep the record for the next page
                            await journal.put(record);
                            return;
                        }
                        // The peer hang watch reported this hang already. The record is gone now.
                        if (marks?.take(record.pageId)) continue;
                        const durationMs = record.lastSeenAt - record.startedAt;
                        hangs.add(1, { outcome : "abandoned" });
                        hangDurationHist.record(secondsOf(durationMs), { outcome : "abandoned" });
                        deps.events?.emit(EVENTS.hang.name, {
                            ...record.attributes,
                            phase : "abandoned",
                            duration_ms : durationMs,
                            "lag.hang.page_id" : record.pageId,
                            "lag.hang.source" : "journal",
                        }, { time : record.startedAt });
                        // In the trace of the page that hung, when its record has the identity of its page view
                        recordHangSpan(deps, {
                            startedAt : record.startedAt,
                            durationMs,
                            attributes : { phase : "abandoned", duration_ms : durationMs, "lag.hang.page_id" : record.pageId, "lag.hang.source" : "journal" },
                            hungPage : record.attributes,
                        });
                    } catch (error) {
                        deps.logger.log("warn", "Could not take a record of the hang journal.", { error, pageId : candidate.pageId, type : "WorkerLagMonitor" });
                    }
                }
                // A mark is necessary only while the journal can have a record of its page
                marks?.prune(wallNow - HANG_JOURNAL_STALE_MS, new Set(records.map(record => record.pageId)));
            }).catch((error : unknown) => {
                deps.logger.log("warn", "Could not read the hang journal.", { error, type : "WorkerLagMonitor" });
            });
        }
        const unpause = conditions?.pauseWhileHidden(monitor);

        return {
            monitor,
            stop : () => {
                stopped = true;
                unpause?.();
                monitor.dispose();
                recorder.dispose();
            },
        };
    });
}
