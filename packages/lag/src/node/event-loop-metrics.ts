import { createCounter, createHistogram, METRICS, secondsOf } from "../metric-catalog.js";
import type { Meter } from "../meter.js";
import { foldTicks, NODE_TIMER_DEPS, type EventLoopWatchDeps, type LoopBlock, type NodeTimer } from "./event-loop.js";

/** The options of `recordEventLoop()`. */
export type EventLoopMetricsOptions = {
    /** The step of the timer, in whole milliseconds. The default is 10. */
    readonly resolutionMs? : number;
    /** A gap between two ticks that is longer than this limit is a block. The default is 50 ms. */
    readonly limitMs? : number;
};

/** The dependencies of `recordEventLoop()`: the clock and the timers. A test gives a clock and timers that it controls. */
export type EventLoopMetricsDeps<Timer extends NodeTimer> = Pick<EventLoopWatchDeps<Timer>, "clock" | "setTimeout" | "clearTimeout">;

/** The recording of the blocks of the event loop, from `recordEventLoop()`. */
export type EventLoopMetrics = {
    /** This method stops the timer. The instruments stay in the meter. A second call does nothing. */
    stop() : void;
};

/**
 * This function records the blocks of the event loop of Node.js as OpenTelemetry metrics. A block is a gap between two ticks
 * of its timer that is longer than the limit: the long task of a service.
 *
 * - `lag.event_loop.blocks` counts the blocks.
 * - `lag.event_loop.block.duration` gets the duration of each block, in seconds. A block of `d` s gives a value from `d` to
 *   `d` plus the resolution. The buckets of the catalog separate the long-task limit (0.05 s) and the stall limit (5 s).
 *
 * The metrics have no attributes, so each service has one series of each. The timer finds a block after its end, outside
 * the context of the code that blocked. Thus a block has no exemplar.
 *
 * The semantic conventions have no name for a block. For their metrics of the event loop (`nodejs.eventloop.delay.*`,
 * `nodejs.eventloop.utilization` and `nodejs.eventloop.time`), use the runtime instrumentation of Node.js. The function
 * `withRuntimeMetrics()` of `@mark1russell7/otel-ts/node/env` starts it.
 *
 * The timer uses `unref()`, thus it does not keep the process alive. A suspend of the computer can give one long block on a
 * clock that continues in the suspend.
 *
 * ```ts
 * import { metrics } from "@opentelemetry/api";
 * import { recordEventLoop } from "@mark1russell7/lag/node";
 *
 * // After the start of the meter provider, for example with startNodeContext() of @mark1russell7/otel-ts/node/context:
 * const blocks = recordEventLoop(metrics.getMeter("lag"));
 * // At the stop of the service, before the shutdown of the meter provider:
 * blocks.stop();
 * ```
 */
export function recordEventLoop(meter : Meter, options? : EventLoopMetricsOptions) : EventLoopMetrics;
export function recordEventLoop<Timer extends NodeTimer>(meter : Meter, options : EventLoopMetricsOptions, deps : EventLoopMetricsDeps<Timer>) : EventLoopMetrics;
export function recordEventLoop<Timer extends NodeTimer>(
    meter : Meter,
    options : EventLoopMetricsOptions = {},
    deps? : EventLoopMetricsDeps<Timer>,
) : EventLoopMetrics {
    const blocks = createCounter(meter, METRICS.eventLoopBlocks);
    const durations = createHistogram(meter, METRICS.eventLoopBlockDuration);
    const onBlock = (block : LoopBlock) : void => {
        blocks.add(1);
        durations.record(secondsOf(block.durationMs));
    };
    // The fold keeps no block and has no histogram: the metrics get each block at its tick.
    const fold = { ...options, maxBlocks : 0 };
    const watch = deps === undefined
        ? foldTicks("recordEventLoop", fold, NODE_TIMER_DEPS, onBlock)
        : foldTicks("recordEventLoop", fold, deps, onBlock);
    return { stop : () => watch.stop() };
}
